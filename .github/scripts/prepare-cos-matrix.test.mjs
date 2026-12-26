import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./prepare-cos-matrix.mjs", import.meta.url));

const jars = ["opanel-paper-26.1-build-2.3.0.jar", "opanel-fabric-26.1-build-2.3.0.jar"];
const libraries = [
  "opanel-pumpkin-x86_64-unknown-linux-gnu-build-2.3.0.so",
  "opanel-pumpkin-aarch64-unknown-linux-gnu-build-2.3.0.so",
  "opanel-pumpkin-x86_64-pc-windows-msvc-build-2.3.0.dll",
  "opanel-pumpkin-x86_64-apple-darwin-build-2.3.0.dylib",
  "opanel-pumpkin-aarch64-apple-darwin-build-2.3.0.dylib",
];

function prepareMatrix(t, assets, tag = "v2.3.0") {
  const tempRoot = path.resolve(tmpdir());
  const directory = fs.mkdtempSync(path.join(tempRoot, "opanel-cos-matrix-"));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(directory)), tempRoot);
    assert(path.basename(directory).startsWith("opanel-cos-matrix-"));
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const outputFile = path.join(directory, "output");
  const result = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: {
      ...process.env,
      RELEASE_ASSETS: JSON.stringify(assets),
      RELEASE_REPOSITORY: "opanel-mc/opanel",
      RELEASE_TAG: tag,
      GITHUB_OUTPUT: outputFile,
    },
  });
  const outputs = fs.existsSync(outputFile) ? Object.fromEntries(
    fs.readFileSync(outputFile, "utf8").trim().split("\n").map((line) => {
      const separator = line.indexOf("=");
      return [line.slice(0, separator), line.slice(separator + 1)];
    }),
  ) : {};
  return { ...result, outputs };
}

test("builds release download URLs for JARs and Pumpkin libraries and ignores unrelated files", (t) => {
  const assets = [...jars, ...libraries];
  const result = prepareMatrix(t, [...assets, "checksums.txt", "sources.zip"]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.outputs.matrix).include, assets.sort().map((asset) => ({
    asset,
    downloadUrl: `https://github.com/opanel-mc/opanel/releases/download/v2.3.0/${asset}`,
  })));
});

test("does not add missing Pumpkin files to older JAR-only releases", (t) => {
  const result = prepareMatrix(t, jars);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.outputs.matrix).include.map(({ asset }) => asset), [...jars].sort());
});

test("preserves prerelease and build metadata versions with or without a v tag prefix", (t) => {
  const version = "2.3.0-rc.1+build.7";
  for(const tag of [version, `v${version}`]) {
    const assets = [`opanel-paper-26.1-build-${version}.jar`, `opanel-pumpkin-x86_64-pc-windows-msvc-build-${version}.dll`];
    const result = prepareMatrix(t, assets, tag);
    assert.equal(result.status, 0, result.stderr);
    const uploads = JSON.parse(result.outputs.matrix).include;
    assert.deepEqual(uploads, assets.map((asset) => ({
      asset,
      downloadUrl: `https://github.com/opanel-mc/opanel/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(asset)}`,
    })));
  }
});

test("requires JAR assets and rejects invalid release filenames or mismatched Pumpkin versions", (t) => {
  for(const assets of [
    [], libraries, ["other.jar"], ["opanel bad.jar"],
    [...jars, "../opanel-pumpkin-x86_64-unknown-linux-gnu-build-2.3.0.so"],
    [...jars, "opanel-pumpkin-x86_64-unknown-linux-gnu-build-2.2.4.so"],
  ]) {
    const result = prepareMatrix(t, assets);
    assert.notEqual(result.status, 0);
    assert.deepEqual(result.outputs, {});
    assert.match(result.stderr, /does not contain any jar assets|Invalid release asset names/);
  }
});

test("rejects invalid release tags", (t) => {
  const result = prepareMatrix(t, jars, "../../bad-version");
  assert.notEqual(result.status, 0);
  assert.deepEqual(result.outputs, {});
  assert.match(result.stderr, /Invalid release tag/);
});
