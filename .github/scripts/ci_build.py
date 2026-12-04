# Retry the Gradle build up to twice for recognized dependency or toolchain download failures.

import os
import random
import re
import subprocess
import sys
import time
from dataclasses import dataclass, field
from email.utils import parsedate_to_datetime
from math import ceil
from urllib.parse import urlsplit


@dataclass
class FailureReport:
    summary: list[str] = field(default_factory=list)
    child_trace: list[str] = field(default_factory=list)
    gradle_trace: list[str] = field(default_factory=list)
    invalid_checksum_archive: str = ""


MAX_RETRIES = 2
REQUEST = re.compile(r"^Could not (?:GET|HEAD) '(https?://[^'\n]+)'", re.M)
RESOURCE = re.compile(r"^Could not get resource '(https?://[^'\n]+)'", re.M)
HTTP_STATUS = re.compile(r"Received status code (\d{3})\b")


def repository_http_error(branch, _report):
    text = "\n".join(branch)
    request = REQUEST.search(text)
    if request:
        status = HTTP_STATUS.search(text, request.end())
        if status and status[1] in ("429", "502", "503", "504"):
            return {"status": status[1], "host": urlsplit(request[1]).hostname}


def repository_connection_error(branch, _report):
    text = "\n".join(branch)
    request = REQUEST.search(text)
    if not request and branch[-1].partition("\n")[0] == "Read timed out":
        request = RESOURCE.search(text)
    if request and not HTTP_STATUS.search(text, request.end()):
        error = re.search(r"\b(?:Connection reset|(?:Read|Connect|Connection) timed out)\b", text[request.end():], re.I)
        if error:
            return {"error": error[0], "host": urlsplit(request[1]).hostname}


def missing_dependency(branch, _report):
    match = re.search(r"^Could not find (?:any version that matches )?([\w.-]+:[\w.-]+:[^\s:]+)\.$", branch[-1], re.M)
    if match:
        return {"module": match[1]}


def missing_plugin(branch, _report):
    match = re.search(r"^Plugin \[id: '([^'\n]+)'[^\n]*\] was not found in any of the following sources:", branch[-1], re.M)
    if match:
        return {"plugin": match[1]}


def invalid_jdk_gzip(branch, report):
    text = "\n".join(branch)
    if "Unable to download toolchain" in text and "Cannot expand TAR" in text:
        error = "Not in GZIP format"
        if error in text or any(line.strip() == "Caused by: java.util.zip.ZipException: " + error
                                for line in report.gradle_trace):
            return {}


def forge_mavenizer_download_error(branch, report):
    if not any(re.fullmatch(r"A problem occurred configuring project '[^']+'\.", line.strip())
               for line in report.summary):
        return
    if not re.fullmatch(r"Process 'command '(?:[^'\n]*[/\\])?java(?:\.exe)?'' finished with non-zero exit value 1", branch[-1]):
        return
    if not any(line.lstrip().startswith("at net.minecraftforge.gradle.internal.MavenizerValueSource.obtain(")
               for line in report.gradle_trace):
        return
    if report.invalid_checksum_archive:
        cause = ("Caused by: net.minecraftforge.java_provisioner.api.JavaProvisionerException: "
                 "Failed to provision Disco download: " + report.invalid_checksum_archive)
        if any(line.rstrip() == cause for line in report.child_trace):
            return {"error": "JDK SHA-256 mismatch"}
    # The network error and download frame must belong to the same child exception.
    error = None
    for line in report.child_trace:
        if line.lstrip().startswith("at "):
            if error and line.lstrip().startswith("at net.minecraftforge.mcmaven.impl.cache.MavenCache.download"):
                return {"error": error}
        elif re.match(r'(?:Caused by: |Exception in thread "main" )java\.net\.http\.Http(?:Connect)?TimeoutException:', line):
            error = "HTTP request timeout"
        elif line.rstrip() in ("Caused by: java.io.IOException: Connection reset",
                               "Caused by: java.net.SocketException: Connection reset"):
            error = "Connection reset"
        else:
            error = None


# Try rules in order for each failure branch. A match supplies the fields for its log message.
RETRY_RULES = (
    ("HTTP {status} from {host}", repository_http_error),
    ("{error} from {host}", repository_connection_error),
    ("Gradle dependency {module} not found", missing_dependency),
    ("Gradle plugin {plugin} not found", missing_plugin),
    ("downloaded JDK is not in GZIP format", invalid_jdk_gzip),
    ("{error} in Forge Mavenizer", forge_mavenizer_download_error),
)


def failure_branches(lines):
    """Yield each path of Gradle causes, from the outermost cause to the leaf."""
    path = []
    for line in lines:
        cause = re.match(r"^( *)> (.*)", line)
        if not cause:
            if path and line.startswith(" " * (path[-1][0] + 1)) and line.strip():
                indent, message = path[-1]
                path[-1] = (indent, message + "\n" + line.strip())
            continue
        # Gradle folds duplicate failures into a count after listing their causes.
        if re.fullmatch(r"There (?:is 1 more failure|are \d+ more failures) with (?:an )?identical causes?\.", cause[2]):
            continue
        indent = len(cause[1])
        if path and indent <= path[-1][0]:
            yield [message for _, message in path]
            while path and indent <= path[-1][0]:
                path.pop()
        path.append((indent, cause[2]))
    if path:
        yield [message for _, message in path]
    else:
        yield ["".join(lines).strip()]


def transient_cause(report):
    first_cause = None
    for branch in failure_branches(report.summary):
        for message, match in RETRY_RULES:
            fields = match(branch, report)
            if fields is not None:
                first_cause = first_cause or message.format(**fields)
                break
        else:
            return None
    return first_cause


def retry_delay(report):
    delay = random.randint(30, 90)
    for value in re.findall(r"\bRetry-After:[ \t]*([^\r\n)]+)", report, re.I):
        value = value.strip()
        try:
            if value.isdigit():
                seconds = int(value)
            else:
                seconds = ceil(parsedate_to_datetime(value).timestamp() - time.time())
        except (ValueError, OverflowError, TypeError):
            continue
        delay = max(delay, seconds)
    return delay


def read_failure_reports(output):
    reports = []
    pending = FailureReport()
    download = ""
    capture = None
    for line in output:
        print(line, end="", flush=True)
        if line.startswith("* "):
            capture = None
            if line.rstrip() == "* What went wrong:":
                reports.append(pending)
                pending = FailureReport()
                download = ""
                capture = reports[-1].summary
            elif line.rstrip() == "* Exception is:" and reports:
                capture = reports[-1].gradle_trace
            continue
        if line.startswith(("> Configure project :", "> Task :")):
            # Parallel task progress may appear in the middle of the failure summary.
            if reports and capture is reports[-1].summary:
                continue
            pending = FailureReport()
            download = ""
            capture = None
        elif line.lstrip().startswith("Downloading "):
            download = line.strip().removeprefix("Downloading ")
        elif line.strip().lower() == "sha256 invalid" and download.startswith(("https://", "http://")):
            pending.invalid_checksum_archive = urlsplit(download).path.rsplit("/", 1)[-1]
        elif line.startswith('Exception in thread "main"'):
            pending.child_trace.clear()
            capture = pending.child_trace
        elif capture is None and line.startswith("Caused by: "):
            capture = pending.child_trace
        if capture is not None:
            capture.append(line)
    return reports


def build(command):
    retries = []
    for attempt in range(MAX_RETRIES + 1):
        with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              encoding="utf-8", errors="replace") as process:
            reports = read_failure_reports(process.stdout)
        result = process.returncode
        if result <= 0 or attempt == MAX_RETRIES:
            break

        causes = [transient_cause(report) for report in reports]
        if not causes or not all(causes):
            break
        delay = retry_delay("".join(line for report in reports for line in report.summary))
        # Leave long rate limits to a later run instead of retrying before Retry-After.
        if delay > 300:
            print(f"Repository requested a {delay}s wait. Skipping the build retry.", flush=True)
            break

        cause = causes[0]
        print(f"Retrying Gradle in {delay}s after {cause} (retry {attempt + 1}/{MAX_RETRIES}).", flush=True)
        time.sleep(delay)
        retries.append(f"{cause} (waited {delay}s)")

    if retries and (summary := os.getenv("GITHUB_STEP_SUMMARY")):
        outcome = "failed again" if result else "recovered"
        with open(summary, "a", encoding="utf-8") as output:
            target = os.environ["BUILD_TARGET"]
            print(f"- `{target}` {outcome} on retry {len(retries)}/{MAX_RETRIES} after {', then '.join(retries)}.", file=output)
    return result


if __name__ == "__main__":
    status = build(sys.argv[1:])
    sys.exit(128 - status if status < 0 else status)
