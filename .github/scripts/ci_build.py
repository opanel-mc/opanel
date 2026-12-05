# Retry a failed Gradle build once on the same CI runner.

import os
import signal
import subprocess
import sys
import time


DEFAULT_RETRY_DELAY_SECONDS = 60


def retry_delay_seconds():
    value = os.getenv("GRADLE_RETRY_DELAY_SECONDS", "").strip()
    if not value:
        return DEFAULT_RETRY_DELAY_SECONDS

    try:
        delay = int(value)
        if delay >= 0:
            return delay
    except ValueError:
        pass

    print(f"GRADLE_RETRY_DELAY_SECONDS must be a non-negative integer. Using {DEFAULT_RETRY_DELAY_SECONDS}s.", flush=True)
    return DEFAULT_RETRY_DELAY_SECONDS


def run_gradle(command):
    status = subprocess.run(command).returncode
    # Represent a signal the same way whether Gradle or its wrapper received it.
    return 128 - status if status < 0 else status


def build(command):
    status = run_gradle(command)
    if status in (0, 128 + signal.SIGINT, 128 + signal.SIGTERM):
        return status

    delay = retry_delay_seconds()
    print(f"Gradle exited with code {status}. Retrying once in {delay}s.", flush=True)
    time.sleep(delay)
    status = run_gradle(command)

    if summary := os.getenv("GITHUB_STEP_SUMMARY"):
        target = os.environ["BUILD_TARGET"]
        outcome = "recovered" if status == 0 else f"exited with code {status}"
        with open(summary, "a", encoding="utf-8") as output:
            print(f"- `{target}` {outcome} on retry (waited {delay}s).", file=output)
    return status


def exit_on_cancel(signum, _frame):
    sys.exit(128 + signum)


if __name__ == "__main__":
    signal.signal(signal.SIGINT, exit_on_cancel)
    signal.signal(signal.SIGTERM, exit_on_cancel)
    sys.exit(build(sys.argv[1:]))
