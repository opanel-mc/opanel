import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import platform_cache as cache


class PlatformCacheTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.runner = self.root / "runner"
        self.runner.mkdir()
        self.output = self.root / "output"
        registry = json.loads(Path("platform-modules.json").read_text(encoding="utf-8"))
        self.target = next(iter(registry["forge"]))
        env = patch.dict(os.environ, {
            "BUILD_TARGET": self.target,
            "GRADLE_USER_HOME": str(self.root),
            "RUNNER_TEMP": str(self.runner),
            "GITHUB_OUTPUT": str(self.output),
            "AWS_ACCESS_KEY_ID": "test",
            "AWS_SECRET_ACCESS_KEY": "test",
        })
        env.start()
        self.addCleanup(env.stop)
        self.directory = self.root / "caches" / cache.PLATFORM_PATHS["forge"]

    def test_inputs_track_the_target_and_its_helpers(self):
        target = "fabric-1.19"
        (self.root / "platform-modules.json").write_text('{"fabric":{"fabric-1.19":["fabric-helper"]}}')
        for path in ["build.gradle", "settings.gradle", "gradle/wrapper/gradle-wrapper.properties",
                     "fabric/fabric-1.19/build.gradle", "fabric/fabric-helper/gradle.properties"]:
            file = self.root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text("initial")
        original = cache.fingerprint(self.root, target)
        (self.root / "fabric/fabric-1.19/.gradle").mkdir()
        (self.root / "gradle.properties").write_text("version=2.4.0")
        self.assertEqual(original, cache.fingerprint(self.root, target))
        (self.root / "fabric/fabric-helper/gradle.properties").write_text("common_minecraft_version=1.20")
        self.assertNotEqual(original, cache.fingerprint(self.root, target))

    @patch("platform_cache.r2")
    def test_hit_restores_intermediates_without_logs_or_old_platform_files(self, r2):
        def transfer(operation, target, *args):
            self.assertEqual(target, self.target)
            if operation == "put-object":
                self.archive = args[-1].read_bytes()
                self.inputs = args[1].removeprefix("inputs=")
            else:
                args[-1].write_bytes(self.archive)
                return subprocess.CompletedProcess([], 0, stdout=self.inputs)

        r2.side_effect = transfer
        data = self.directory / ".global" / "decompile"
        data.mkdir(parents=True)
        (data / "output.jar").write_bytes(b"compiled")
        (data / "output.jar.cache").write_bytes(b"inputs")
        (data / "log.txt").write_text("log")
        cache.main("save")
        (data / "other-version.jar").write_bytes(b"unrelated")
        cache.main("restore")
        self.assertEqual((data / "output.jar").read_bytes(), b"compiled")
        self.assertEqual((data / "output.jar.cache").read_bytes(), b"inputs")
        self.assertFalse((data / "log.txt").exists())
        self.assertFalse((data / "other-version.jar").exists())
        self.assertFalse(self.output.exists())

    @patch("platform_cache.r2")
    def test_missing_stale_and_corrupt_objects_are_misses(self, r2):
        r2.side_effect = subprocess.CalledProcessError(1, "aws", stderr="NoSuchKey")
        cache.main("restore")
        r2.side_effect = None
        r2.return_value.stdout = "old"
        cache.main("restore")

        def invalid_download(*args):
            args[-1].write_bytes(b"invalid")
            return subprocess.CompletedProcess([], 0, stdout=cache.fingerprint(Path.cwd(), self.target))

        r2.side_effect = invalid_download
        cache.main("restore")
        self.assertEqual(self.output.read_text().splitlines(), ["miss=true"] * 3)
        self.assertFalse(self.directory.exists())

    @patch("platform_cache.r2")
    def test_read_failure_does_not_request_an_overwrite(self, r2):
        r2.side_effect = subprocess.CalledProcessError(1, "aws", stderr="AccessDenied")
        with self.assertRaises(subprocess.CalledProcessError):
            cache.main("restore")
        self.assertFalse(self.output.exists())

    @patch("platform_cache.r2")
    def test_missing_credentials_skip_r2(self, r2):
        os.environ["AWS_ACCESS_KEY_ID"] = ""
        cache.main("restore")
        cache.main("save")
        r2.assert_not_called()
        self.assertFalse(self.output.exists())
