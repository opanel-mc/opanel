# Retry a failed Gradle build once on the same CI runner.

import os
import signal
import subprocess
import sys
import time


DEFAULT_RETRY_DELAY_SECONDS = 60
CANCELLATION_SIGNALS = (signal.SIGINT, signal.SIGTERM)
CANCELLATION_GRACE_SECONDS = 5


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
    cancellation = None

    def record_cancellation(signum, _frame):
        nonlocal cancellation
        if cancellation is None:
            cancellation = signum

    previous_handlers = {signum: signal.signal(signum, record_cancellation) for signum in CANCELLATION_SIGNALS}
    try:
        with subprocess.Popen(command) as process:
            status = None
            # Check for cancellation outside the signal handler, including signals received during launch.
            while status is None and cancellation is None:
                try:
                    status = process.wait(timeout=0.25)
                except subprocess.TimeoutExpired:
                    continue

            if status is None:
                process.send_signal(signal.SIGTERM if os.name == "nt" else cancellation)
                try:
                    process.wait(timeout=CANCELLATION_GRACE_SECONDS)
                except subprocess.TimeoutExpired:
                    process.kill()
    finally:
        for signum, handler in previous_handlers.items():
            signal.signal(signum, handler)

    if cancellation is not None:
        return 128 + cancellation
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
    for signum in CANCELLATION_SIGNALS:
        signal.signal(signum, exit_on_cancel)
    sys.exit(build(sys.argv[1:]))
