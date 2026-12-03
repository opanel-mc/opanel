# Retry the Gradle build once if a dependency download fails with a transient network error.

import os
import random
import re
import subprocess
import sys
import time
from email.utils import parsedate_to_datetime
from math import ceil
from urllib.parse import urlsplit


def transient_cause(lines):
    """Identify the failed repository request in a Gradle 'What went wrong' section."""
    first_cause = None
    for index, line in enumerate(lines):
        if re.match(r"\s*> Could not find \S", line):
            return None
        request = re.search(r"Could not (?:GET|HEAD) '(https?://[^']+)'\.?", line)
        if not request:
            continue
        detail = line[request.end():]
        indent = len(line) - len(line.lstrip())
        for cause in lines[index + 1:]:
            if not cause.startswith(" " * (indent + 1)):
                break
            detail += "\n" + cause
        status = re.search(r"Received status code (\d{3})\b", detail)
        if status:
            if status[1] not in ("429", "502", "503", "504"):
                return None
            reason = f"HTTP {status[1]}"
        else:
            connection = re.search(r"\b(?:Connection reset|(?:Read|Connect|Connection) timed out)\b", detail, re.I)
            if not connection:
                return None
            reason = connection[0]
        if first_cause is None:
            first_cause = f"{reason} from {urlsplit(request[1]).hostname}"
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


def build(command):
    sections = []
    in_failure = False
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          encoding="utf-8", errors="replace") as process:
        for line in process.stdout:
            print(line, end="", flush=True)
            if line.startswith("* "):
                in_failure = line.rstrip() == "* What went wrong:"
                if in_failure:
                    sections.append([])
            elif in_failure:
                sections[-1].append(line)
    if process.returncode <= 0:
        return process.returncode

    causes = [transient_cause(section) for section in sections]
    if not causes or not all(causes):
        return process.returncode
    delay = retry_delay("".join(line for section in sections for line in section))
    # Leave long rate limits to a later run instead of retrying before Retry-After.
    if delay > 300:
        print(f"Repository requested a {delay}s wait. Skipping the build retry.", flush=True)
        return process.returncode

    cause = causes[0]
    print(f"Retrying Gradle once in {delay}s after {cause}.", flush=True)
    time.sleep(delay)
    result = subprocess.run(command).returncode
    if summary := os.getenv("GITHUB_STEP_SUMMARY"):
        outcome = "failed again" if result else "recovered"
        with open(summary, "a", encoding="utf-8") as output:
            target = os.environ["BUILD_TARGET"]
            print(f"- `{target}` {outcome} on retry after {cause} (waited {delay}s).", file=output)
    return result


if __name__ == "__main__":
    status = build(sys.argv[1:])
    sys.exit(128 - status if status < 0 else status)
