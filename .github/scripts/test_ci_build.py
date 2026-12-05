import io
import os
import signal
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from ci_build import build


class GradleRetryTest(unittest.TestCase):
    def test_build_attempts_and_final_status(self):
        cases = [
            ([0], 0, ""),
            ([1, 0], 0, "recovered on retry"),
            ([1, 9], 9, "exited with code 9 on retry"),
            ([130], 130, ""),
            ([143], 143, ""),
        ]
        for statuses, expected_code, expected_summary in cases:
            with self.subTest(statuses=statuses), tempfile.TemporaryDirectory() as directory:
                attempts = Path(directory, "attempts")
                summary = Path(directory, "summary")
                # Persist the attempt count across invocations of the same command.
                script = (
                    "import sys\nfrom pathlib import Path\n"
                    "p = Path(sys.argv[1])\n"
                    "attempt = int(p.read_text()) if p.exists() else 0\n"
                    "p.write_text(str(attempt + 1))\n"
                    "raise SystemExit(int(sys.argv[attempt + 2]))\n"
                )
                command = [sys.executable, "-c", script, str(attempts), *map(str, statuses)]
                env = {
                    "GITHUB_STEP_SUMMARY": str(summary),
                    "BUILD_TARGET": "fabric-1.21",
                    "GRADLE_RETRY_DELAY_SECONDS": "42",
                }
                with patch.dict(os.environ, env), \
                        patch("ci_build.time.sleep") as sleep, redirect_stdout(io.StringIO()):
                    self.assertEqual(build(command), expected_code)
                self.assertEqual(int(attempts.read_text()), len(statuses))
                if expected_summary:
                    sleep.assert_called_once_with(42)
                    self.assertIn(f"`fabric-1.21` {expected_summary} (waited 42s)", summary.read_text())
                else:
                    sleep.assert_not_called()
                    self.assertFalse(summary.exists())

    def test_retry_delay_configuration(self):
        for config, expected_delay in [(None, 60), ("", 60), ("0", 0), ("-1", 60), ("1.5", 60)]:
            with self.subTest(config=config), patch.dict(os.environ, clear=True), \
                    patch("ci_build.run_gradle", side_effect=[1, 0]), \
                    patch("ci_build.time.sleep") as sleep, redirect_stdout(io.StringIO()) as output:
                if config is not None:
                    os.environ["GRADLE_RETRY_DELAY_SECONDS"] = config
                self.assertEqual(build(["./gradlew"]), 0)
                sleep.assert_called_once_with(expected_delay)
                if config in ("-1", "1.5"):
                    self.assertIn("GRADLE_RETRY_DELAY_SECONDS must be a non-negative integer", output.getvalue())

    def test_gradle_terminated_by_signal(self):
        for signum in (signal.SIGINT, signal.SIGTERM):
            with self.subTest(signum=signum), patch("ci_build.subprocess.run") as run:
                run.return_value.returncode = -signum
                self.assertEqual(build(["./gradlew"]), 128 + signum)
                run.assert_called_once_with(["./gradlew"])

    def test_cancel_during_retry_delay(self):
        with patch.dict(os.environ, GRADLE_RETRY_DELAY_SECONDS="60"), patch("ci_build.subprocess.run") as run, \
                patch("ci_build.time.sleep", side_effect=KeyboardInterrupt), redirect_stdout(io.StringIO()):
            run.return_value.returncode = 1
            with self.assertRaises(KeyboardInterrupt):
                build(["./gradlew"])
            run.assert_called_once_with(["./gradlew"])
