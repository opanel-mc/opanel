import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from ci_build import build, retry_delay, transient_cause


REQUEST = "   > Could not HEAD 'https://repo.maven.apache.org/maven2/a.jar'."
RATE_LIMIT = REQUEST + " Received status code 429 from server: Too Many Requests"


class GradleRetryTest(unittest.TestCase):
    def test_repository_failures(self):
        for status in (429, 502, 503, 504):
            with self.subTest(status=status):
                self.assertEqual(transient_cause([REQUEST + f" Received status code {status} from server"]),
                                 f"HTTP {status} from repo.maven.apache.org")
        for reason in ("Connection reset", "Read timed out", "Connect timed out"):
            with self.subTest(reason=reason):
                lines = [REQUEST, "      > Got socket exception during request.", "         > " + reason]
                self.assertEqual(transient_cause(lines), reason + " from repo.maven.apache.org")

    def test_permanent_and_unconfirmed_failures(self):
        for detail in ("Received status code 401", "Received status code 403", "Received status code 404",
                       "PKIX path building failed"):
            self.assertIsNone(transient_cause([RATE_LIMIT, REQUEST + " " + detail]))
        self.assertIsNone(transient_cause(["Could not resolve example:missing:1"]))
        self.assertIsNone(transient_cause(["Plugin [id: 'missing'] was not found"]))
        self.assertIsNone(transient_cause([RATE_LIMIT, "   > Could not find example:missing:1."]))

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

    def test_build_retries_once_and_preserves_final_status(self):
        report = "* What went wrong:\n> Could not resolve oshi-core.\n" + RATE_LIMIT + "\n* Try:\n"
        for status, outcome in ((0, "recovered"), (9, "failed again")):
            with self.subTest(status=status):
                code, attempts, waits, summary = self.run_build([report, ""], [1, status])
                self.assertEqual((code, attempts, waits), (status, 2, 1))
                self.assertIn(outcome, summary)
                self.assertIn("fabric-1.21.11", summary)
                self.assertIn("HTTP 429 from repo.maven.apache.org", summary)

    def test_unrelated_output_and_long_rate_limits_do_not_retry(self):
        compilation = "* What went wrong:\nCompilation failed\n* Try:\n"
        failure = "* What went wrong:\n" + RATE_LIMIT + "\n"
        for report, status in ((RATE_LIMIT, 0), (RATE_LIMIT + "\n" + compilation, 1),
                               (failure + "* Try:\n" + compilation, 1), (failure + "Retry-After: 600", 1)):
            with self.subTest(report=report):
                self.assertEqual(self.run_build([report], [status]), (status, 1, 0, ""))
