import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from ci_build import FailureReport, build, retry_delay, transient_cause


REQUEST = "   > Could not HEAD 'https://repo.maven.apache.org/maven2/a.jar'."
RATE_LIMIT = REQUEST + " Received status code 429 from server: Too Many Requests"
PLUGIN = "Plugin [id: 'net.minecraftforge.gradle', version: '[7.0.17,8)'] was not found in any of the following sources:"
MODULE = "   > Could not find org.jetbrains:annotations:26.0.2."
FORGE_REPORT = (
    "\n* What went wrong:\nA problem occurred configuring project ':forge-1.20.6'.\n"
    "> Process 'command '/opt/jdk/bin/java'' finished with non-zero exit value 1\n"
    "\n* Try:\n\n* Exception is:\n"
    "Caused by: org.gradle.process.internal.ExecException: Process exited with non-zero exit value 1\n"
    "\tat net.minecraftforge.gradle.internal.MavenizerValueSource.obtain(MavenizerValueSource.java:37)\n"
)


class GradleRetryTest(unittest.TestCase):
    def test_repository_failures(self):
        for status in (429, 502, 503, 504):
            with self.subTest(status=status):
                report = FailureReport(summary=[REQUEST + f" Received status code {status} from server"])
                self.assertEqual(transient_cause(report), f"HTTP {status} from repo.maven.apache.org")
        for reason in ("Connection reset", "Read timed out", "Connect timed out"):
            with self.subTest(reason=reason):
                lines = [REQUEST, "      > Got socket exception during request.", "         > " + reason]
                self.assertEqual(transient_cause(FailureReport(summary=lines)), reason + " from repo.maven.apache.org")

    def test_permanent_and_unconfirmed_failures(self):
        for detail in ("Received status code 401", "Received status code 403", "Received status code 404",
                       "PKIX path building failed"):
            self.assertIsNone(transient_cause(FailureReport(summary=[RATE_LIMIT, REQUEST + " " + detail])))
        for lines in (["Could not resolve example:missing:1"], ["> Could not find method implementation()"],
                      ["> Project with path ':missing' could not be found"], ["> Compilation failed"],
                      [MODULE, "      > Could not GET 'https://example.org/a.pom'. Received status code 401"]):
            self.assertIsNone(transient_cause(FailureReport(summary=lines)))

    def test_resource_read_timeout(self):
        resource = "   > Could not get resource 'https://maven.fabricmc.net/net/fabricmc/mercury.jar'."
        timeout = "      > Read timed out"
        self.assertEqual(transient_cause(FailureReport(summary=[resource, timeout])),
                         "Read timed out from maven.fabricmc.net")
        for lines in ([resource], [resource, "> Read timed out"],
                      [resource, "      > Received status code 403 from server: Read timed out"]):
            self.assertIsNone(transient_cause(FailureReport(summary=lines)))

    def test_missing_plugins_and_dependencies(self):
        cases = [
            ([PLUGIN], "Gradle plugin net.minecraftforge.gradle not found"),
            (["> Could not resolve all files for configuration ':compileClasspath'.", MODULE,
              "     Searched in the following locations:", "       - https://repo.example/test.pom",
              "> There are 22 more failures with identical causes."],
             "Gradle dependency org.jetbrains:annotations:26.0.2 not found"),
        ]
        for lines, cause in cases:
            self.assertEqual(transient_cause(FailureReport(summary=lines)), cause)
        self.assertIsNone(transient_cause(FailureReport(summary=["> There are 22 more failures with identical causes."])))

    def test_invalid_gzip_requires_a_downloaded_toolchain(self):
        branch = ("> Unable to download toolchain matching the requirements from 'https://example.org/jdk', "
                  "due to: Cannot expand TAR 'jdk.tar.gz'.")
        trace = ["Caused by: java.util.zip.ZipException: Not in GZIP format"]
        report = FailureReport(summary=[branch], gradle_trace=trace)
        self.assertEqual(transient_cause(report), "downloaded JDK is not in GZIP format")
        self.assertIsNone(transient_cause(FailureReport(summary=[branch])))
        self.assertIsNone(transient_cause(FailureReport(summary=["> Cannot expand TAR 'assets.tar.gz'."], gradle_trace=trace)))

    def test_each_failure_branch_needs_a_matching_rule(self):
        report = FailureReport(summary=["> Could not resolve dependencies.", RATE_LIMIT, REQUEST, "      > Read timed out"])
        self.assertEqual(transient_cause(report), "HTTP 429 from repo.maven.apache.org")

        report.summary.append("   > Compilation failed")
        self.assertIsNone(transient_cause(report))
        # An HTTP status takes precedence over timeout wording from that response.
        report = FailureReport(summary=[REQUEST + " Received status code 403 from server: Read timed out"])
        self.assertIsNone(transient_cause(report))

    @patch("ci_build.random.randint", return_value=42)
    @patch("ci_build.time.time", return_value=0)
    def test_retry_after(self, _now, _jitter):
        self.assertEqual(retry_delay(""), 42)
        self.assertEqual(retry_delay("Retry-After: invalid\nRetry-After: 120"), 120)
        self.assertEqual(retry_delay("Retry-After: Thu, 01 Jan 1970 00:01:30 GMT"), 90)

    def run_build(self, reports, statuses):
        # A fresh command invocation must see the same workspace as the first.
        with tempfile.TemporaryDirectory() as directory:
            attempts = Path(directory, "attempts")
            summary = Path(directory, "summary")
            script = (
                f"from pathlib import Path\np = Path({str(attempts)!r})\n"
                "i = int(p.read_text()) if p.exists() else 0\np.write_text(str(i + 1))\n"
                f"print({reports!r}[i])\nraise SystemExit({statuses!r}[i])"
            )
            with patch.dict(os.environ, GITHUB_STEP_SUMMARY=str(summary), BUILD_TARGET="fabric-1.21.11"), \
                    patch("ci_build.time.sleep") as sleep, redirect_stdout(io.StringIO()):
                status = build([sys.executable, "-c", script])
            return status, int(attempts.read_text()), sleep.call_count, summary.read_text() if summary.exists() else ""

    def test_build_rechecks_each_attempt_and_preserves_final_status(self):
        report = "* What went wrong:\n> Could not resolve oshi-core.\n" + RATE_LIMIT + "\n* Try:\n"
        plugin = "* What went wrong:\n" + PLUGIN + "\n* Try:\n"
        permanent = "* What went wrong:\n> Compilation failed\n"
        cases = [
            ([report, ""], [1, 0], "recovered on retry 1/2"),
            ([report, permanent], [1, 9], "failed again on retry 1/2"),
            ([report, report.replace("* Try:", "Retry-After: 600\n* Try:")], [1, 7], "failed again on retry 1/2"),
            ([report, plugin, ""], [1, 1, 0], "recovered on retry 2/2"),
            ([report, plugin, report], [1, 1, 9], "failed again on retry 2/2"),
        ]
        for logs, statuses, outcome in cases:
            with self.subTest(outcome=outcome, statuses=statuses):
                code, attempts, waits, summary = self.run_build(logs, statuses)
                self.assertEqual((code, attempts, waits), (statuses[-1], len(logs), len(logs) - 1))
                self.assertIn(outcome, summary)
                self.assertIn("fabric-1.21.11", summary)
                self.assertIn("HTTP 429 from repo.maven.apache.org", summary)
                if len(logs) == 3:
                    self.assertIn("Gradle plugin net.minecraftforge.gradle not found", summary)

    def test_interleaved_task_progress_keeps_the_full_failure_summary(self):
        report = (
            "* What went wrong:\n> Task :paper-26.1:compileJava FAILED\n"
            "Execution failed for task ':paper-26.1:compileJava'.\n"
            "> Could not resolve all files for configuration ':paper-26.1:compileClasspath'.\n"
            + RATE_LIMIT + "\n"
        )
        self.assertEqual(self.run_build([report, ""], [1, 0])[:3], (0, 2, 1))
        mixed = report + "> Task :core:jar UP-TO-DATE\n   > Compilation failed\n"
        self.assertEqual(self.run_build([mixed], [1]), (1, 1, 0, ""))

    def test_forge_jdk_checksum_must_match_the_failed_download(self):
        download = ("    Downloading https://example.org/releases/OpenJDK8.tar.gz\n"
                    "    Verifying checksums\n      sha256 Invalid\n")
        child = (
            'Exception in thread "main" java.lang.RuntimeException: Failed to execute task\n'
            "Caused by: net.minecraftforge.java_provisioner.api.JavaProvisionerException: "
            "Failed to provision Disco download: OpenJDK8.tar.gz\n"
        )
        banner = "[Incubating] Problems report is available at: file:///report.html\n"
        report = FORGE_REPORT.replace("* What went wrong:\n", "* What went wrong:\n" + banner)
        code, attempts, waits, summary = self.run_build([download + child + report, ""], [1, 0])
        self.assertEqual((code, attempts, waits), (0, 2, 1))
        self.assertIn("JDK SHA-256 mismatch", summary)
        for log in (child + report, download + report, download.replace("OpenJDK8.tar.gz", "other.jar") + child + report,
                    download + "> Task :other\n" + child + report):
            with self.subTest(log=log):
                self.assertEqual(self.run_build([log], [1]), (1, 1, 0, ""))

    def test_forge_mavenizer_subprocess_download_errors(self):
        timeout = "Caused by: java.net.http.HttpTimeoutException: request timed out"
        reset = "Caused by: java.io.IOException: Connection reset"
        child = (
            'Exception in thread "main" net.minecraftforge.mcmaven.impl.util.Task$DependencyException: Failed to execute task\n'
            f"{timeout}\n"
            "\tat java.net.http/jdk.internal.net.http.HttpClientImpl.send(HttpClientImpl.java:921)\n"
            "\tat net.minecraftforge.mcmaven.impl.cache.MavenCache.downloadFile(MavenCache.java:288)\n"
        )
        report = FORGE_REPORT
        main_timeout = ('Exception in thread "main" java.net.http.HttpTimeoutException: request timed out\n'
                        '\tat net.minecraftforge.mcmaven.impl.cache.MavenCache.downloadFile(MavenCache.java:288)\n')
        code, attempts, waits, summary = self.run_build([main_timeout + report, ""], [1, 0])
        self.assertEqual((code, attempts, waits), (0, 2, 1))
        self.assertIn("HTTP request timeout in Forge Mavenizer", summary)
        for error, expected in ((timeout, "HTTP request timeout"), (reset, "Connection reset"),
                                ("Caused by: java.net.SocketException: Connection reset", "Connection reset")):
            with self.subTest(error=error):
                code, attempts, waits, summary = self.run_build([child.replace(timeout, error) + report, ""], [1, 0])
                self.assertEqual((code, attempts, waits), (0, 2, 1))
                self.assertIn(expected + " in Forge Mavenizer", summary)

        for log in (report, child.replace("HttpTimeoutException", "IOException") + report,
                    main_timeout.replace("MavenCache.downloadFile", "OtherTask.run") + report,
                    child.replace(timeout, reset + "\nCaused by: java.io.IOException: Disk full") + report,
                    child.replace("MavenCache.downloadFile", "OtherTask.run") + report,
                    child + report.replace("MavenizerValueSource.obtain", "OtherPlugin.run"),
                    child + "> Configure project :another-project\n" + report,
                    child + report.replace("A problem occurred configuring project ':forge-1.20.6'.", "Compilation failed."),
                    child + report + "* What went wrong:\nCompilation failed\n"):
            with self.subTest(log=log):
                self.assertEqual(self.run_build([log], [1]), (1, 1, 0, ""))

    def test_unrelated_output_and_long_rate_limits_do_not_retry(self):
        compilation = "* What went wrong:\nCompilation failed\n* Try:\n"
        failure = "* What went wrong:\n" + RATE_LIMIT + "\n"
        for report, status in ((RATE_LIMIT, 0), (RATE_LIMIT + "\n" + compilation, 1),
                               (failure + "* Try:\n" + compilation, 1), (failure + "Retry-After: 600", 1)):
            with self.subTest(report=report):
                self.assertEqual(self.run_build([report], [status]), (status, 1, 0, ""))
