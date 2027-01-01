"""Restore or save one Minecraft version's Gradle intermediates on a CI runner."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile


PLATFORM_PATHS = {
    "forge": "minecraftforge/forgegradle/mavenizer/caches/forge",
    "fabric": "fabric-loom/minecraftMaven",
    "neoforge": "neoformruntime/intermediate_results",
}


def fingerprint(root, target):
    platform = target.split("-", 1)[0]
    registry = json.loads((root / "platform-modules.json").read_text(encoding="utf-8"))
    helpers = registry[platform][target]
    # The root build selects Loom and each ForgeGradle version selects its Mavenizer.
    files = [root / "build.gradle", root / "settings.gradle", root / "gradle/wrapper/gradle-wrapper.properties"]
    for module in [target, *helpers]:
        directory = root / platform / module
        files.extend(sorted(path for path in directory.glob("*.gradle") if path.is_file()))
        properties = directory / "gradle.properties"
        if properties.is_file():
            files.append(properties)

    digest = hashlib.sha256()
    for path in files:
        digest.update(path.relative_to(root).as_posix().encode())
        digest.update(b"\0")
        digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def r2(operation, target, *args):
    account = os.environ["R2_CACHE_ACCOUNT_ID"]
    # Keep a single object per target. Its metadata identifies the build inputs.
    return subprocess.run([
        "aws", "s3api", operation, "--endpoint-url", f"https://{account}.r2.cloudflarestorage.com",
        "--region", "auto", "--bucket", os.environ["R2_CACHE_BUCKET"],
        "--key", f"gradle/v1/{target}.tar.zst", *args,
    ], capture_output=True, text=True, check=True, env={
        **os.environ,
        "AWS_REQUEST_CHECKSUM_CALCULATION": "when_required",
        "AWS_RESPONSE_CHECKSUM_VALIDATION": "when_required",
    })


def restore(target, inputs, directory, temp):
    archive = temp / "cache.tar.zst"
    try:
        result = r2("get-object", target, "--query", "Metadata.inputs", "--output", "text", archive)
    except subprocess.CalledProcessError as error:
        if "NoSuchKey" in error.stderr or "(404)" in error.stderr:
            return False
        raise
    if result.stdout.strip() != inputs:
        return False

    # Validate and unpack away from Gradle so failed downloads leave a cold build.
    unpacked = temp / "unpacked"
    try:
        subprocess.run(["zstd", "-dq", archive, "-o", temp / "cache.tar"], check=True, stderr=subprocess.PIPE)
        with tarfile.open(temp / "cache.tar") as contents:
            for entry in contents:
                if entry.isfile():
                    contents.extract(entry, unpacked, filter="data")
    except (subprocess.CalledProcessError, tarfile.TarError):
        print(f"Invalid platform cache for {target}, rebuilding.")
        return False
    if not unpacked.is_dir():
        return False
    unpacked.rename(directory)
    return True


def save(target, inputs, directory, temp):
    if not directory.is_dir() or not any(directory.iterdir()):
        print(f"No platform cache generated for {target}.")
        return
    archive = temp / "cache.tar.zst"
    subprocess.run([
        "tar", "--zstd", "-cf", archive, "--exclude=*.log", "--exclude=log.txt",
        "--exclude=*.lock", "-C", directory, ".",
    ], check=True)
    r2("put-object", target, "--metadata", f"inputs={inputs}", "--body", archive)
    print(f"Saved {target} platform cache ({archive.stat().st_size // 1024} KiB).")


def main(operation):
    if not os.getenv("AWS_ACCESS_KEY_ID") or not os.getenv("AWS_SECRET_ACCESS_KEY"):
        print("R2 credentials unavailable, skipping platform cache.")
        return

    target = os.environ["BUILD_TARGET"]
    inputs = fingerprint(Path.cwd(), target)
    gradle_home = Path(os.getenv("GRADLE_USER_HOME", Path.home() / ".gradle"))
    directory = gradle_home / "caches" / PLATFORM_PATHS[target.split("-", 1)[0]]
    directory.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=directory.parent) as work:
        temp = Path(work)
        if operation == "restore":
            # Older setup-gradle archives may contain a different target's files.
            if directory.exists():
                shutil.move(directory, Path(os.environ["RUNNER_TEMP"]) / "previous-platform-cache")
            if restore(target, inputs, directory, temp):
                print(f"Restored {target} platform cache.")
            else:
                print(f"Cache miss for {target}.")
                with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
                    print("miss=true", file=output)
        elif operation == "save":
            save(target, inputs, directory, temp)


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except subprocess.CalledProcessError as error:
        if error.stderr:
            print(error.stderr, file=sys.stderr)
        sys.exit(error.returncode)
