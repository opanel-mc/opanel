import io
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from ci_build import CANCELLATION_GRACE_SECONDS, build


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
            with self.subTest(signum=signum), patch("ci_build.subprocess.Popen") as start:
                start.return_value.__enter__.return_value.wait.return_value = -signum
                self.assertEqual(build(["./gradlew"]), 128 + signum)
                start.assert_called_once_with(["./gradlew"])

    def test_cancel_during_retry_delay(self):
        with patch.dict(os.environ, GRADLE_RETRY_DELAY_SECONDS="60"), patch("ci_build.run_gradle") as run, \
                patch("ci_build.time.sleep", side_effect=KeyboardInterrupt), redirect_stdout(io.StringIO()):
            run.return_value = 1
            with self.assertRaises(KeyboardInterrupt):
                build(["./gradlew"])
            run.assert_called_once_with(["./gradlew"])

    def test_force_kills_child_after_cancellation_grace_period(self):
        command = ["./gradlew"]
        with patch("ci_build.subprocess.Popen") as start:
            process = start.return_value.__enter__.return_value

            def unresponsive_child(*, timeout):
                signal.raise_signal(signal.SIGTERM)
                raise subprocess.TimeoutExpired(command, timeout)

            process.wait.side_effect = unresponsive_child
            self.assertEqual(build(command), 128 + signal.SIGTERM)
            process.send_signal.assert_called_once_with(signal.SIGTERM)
            process.wait.assert_called_with(timeout=CANCELLATION_GRACE_SECONDS)
            process.kill.assert_called_once_with()
            start.assert_called_once_with(command)

    @unittest.skipUnless(os.name == "posix", "requires POSIX process signals")
    def test_cancel_forwards_signal_to_running_child_without_retry(self):
        child_script = """
import signal
import sys
import time
from pathlib import Path

directory = Path(sys.argv[1])

def cancel(signum, _frame):
    (directory / "received").write_text(str(signum))
    sys.exit(1)

for signum in (signal.SIGINT, signal.SIGTERM):
    signal.signal(signum, cancel)
with (directory / "attempts").open("a") as attempts:
    print("started", file=attempts)
time.sleep(15)
raise SystemExit(1)
"""
        wrapper_script = Path(__file__).with_name("ci_build.py")
        for signum in (signal.SIGINT, signal.SIGTERM):
            with self.subTest(signum=signum), tempfile.TemporaryDirectory() as directory:
                attempts = Path(directory, "attempts")
                received = Path(directory, "received")
                command = [sys.executable, str(wrapper_script), sys.executable, "-c", child_script, directory]
                env = dict(os.environ, GRADLE_RETRY_DELAY_SECONDS="0", GITHUB_STEP_SUMMARY="")
                with subprocess.Popen(command, env=env) as wrapper:
                    try:
                        deadline = time.monotonic() + 5
                        while time.monotonic() < deadline and wrapper.poll() is None:
                            if attempts.exists() and attempts.read_text():
                                break
                            time.sleep(0.02)
                        else:
                            self.fail("Gradle test process did not start")
                        wrapper.send_signal(signum)
                        self.assertEqual(wrapper.wait(timeout=8), 128 + signum)
                    finally:
                        if wrapper.poll() is None:
                            wrapper.kill()
                self.assertEqual(received.read_text(), str(signum))
                self.assertEqual(attempts.read_text().splitlines(), ["started"])
