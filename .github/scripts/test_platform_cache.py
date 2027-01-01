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

    def transfer(self, operation, target, *args):
        self.assertEqual(target, self.target)
        if operation == "put-object":
            self.archive = args[-1].read_bytes()
            self.inputs = args[1].removeprefix("inputs=")
        else:
            args[-1].write_bytes(self.archive)
            return subprocess.CompletedProcess([], 0, stdout=self.inputs)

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
    def test_forge_restores_dependencies_and_tools_on_a_clean_runner(self, r2):
        r2.side_effect = self.transfer
        files = [
            "forge/.global/decompile/output.jar",
            "maven/forge/net/minecraftforge/forge/userdev.jar",
            "maven/forge/net/minecraftforge/forge/userdev.jar.sha1",
            "maven/forge/de/oceanlabs/mcp/mcp_config.zip",
            "maven/mcp-tools/net/minecraftforge/installertools/tool.jar",
        ]
        for path in files + ["maven/mojang/client.jar", "minecraft_tasks/client.jar"]:
            file = self.directory / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(path)
        cache.main("save")
        self.directory.rename(self.root / "old-runner")
        cache.main("restore")
        restored = [p.relative_to(self.directory).as_posix() for p in self.directory.rglob("*") if p.is_file()]
        self.assertCountEqual(restored, files)
        for path in files:
            self.assertEqual((self.directory / path).read_text(), path)
        self.assertFalse(self.output.exists())

    @patch("platform_cache.r2")
    def test_hit_restores_intermediates_without_logs_or_old_platform_files(self, r2):
        r2.side_effect = self.transfer
        data = self.directory / "forge" / ".global" / "decompile"
        data.mkdir(parents=True)
        (data / "output.jar").write_bytes(b"compiled")
        (data / "output.jar.cache").write_bytes(b"inputs")
        (data / "log.txt").write_text("log")
        tools = self.directory / "maven" / "mcp-tools"
        tools.mkdir(parents=True)
        (tools / "cached.jar").write_bytes(b"cached")
        cache.main("save")
        (tools / "cached.jar").rename(tools / "local.jar")
        (data / "other-version.jar").write_bytes(b"unrelated")
        unrelated = self.directory / "maven" / "mojang" / "client.jar"
        unrelated.parent.mkdir(parents=True)
        unrelated.write_bytes(b"local")
        cache.main("restore")
        self.assertEqual((data / "output.jar").read_bytes(), b"compiled")
        self.assertEqual((data / "output.jar.cache").read_bytes(), b"inputs")
        self.assertFalse((data / "log.txt").exists())
        self.assertFalse((data / "other-version.jar").exists())
        self.assertTrue((tools / "local.jar").exists())
        self.assertEqual((tools / "cached.jar").read_bytes(), b"cached")
        self.assertEqual(unrelated.read_bytes(), b"local")
        self.assertFalse(self.output.exists())

    @patch("platform_cache.r2")
    def test_existing_maven_downloads_survive_a_miss(self, r2):
        tools = self.directory / "maven" / "mcp-tools"
        tools.mkdir(parents=True)
        (tools / "local.jar").write_bytes(b"local")
        r2.side_effect = subprocess.CalledProcessError(1, "aws", stderr="NoSuchKey")
        cache.main("restore")
        self.assertEqual((tools / "local.jar").read_bytes(), b"local")

    @patch("platform_cache.r2")
    def test_forge_does_not_save_only_downloads(self, r2):
        tools = self.directory / "maven" / "mcp-tools"
        tools.mkdir(parents=True)
        (tools / "tool.jar").write_bytes(b"tool")
        cache.main("save")
        r2.assert_not_called()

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
