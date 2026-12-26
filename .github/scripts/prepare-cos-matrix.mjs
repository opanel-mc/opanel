import { appendFileSync } from "node:fs";

const releaseAssets = process.env.RELEASE_ASSETS;
const releaseRepository = process.env.RELEASE_REPOSITORY;
const releaseTag = process.env.RELEASE_TAG;

if(!releaseAssets || !releaseRepository || !releaseTag) {
  throw new Error("RELEASE_ASSETS, RELEASE_REPOSITORY and RELEASE_TAG are required");
}
if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(releaseRepository)) {
  throw new Error(`Invalid release repository: ${releaseRepository}`);
}

const version = releaseTag.replace(/^v(?=\d)/, "");
if(!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`Invalid release tag: ${releaseTag}`);
}

const assets = JSON.parse(releaseAssets)
  .filter((name) => /\.(jar|so|dll|dylib)$/.test(name))
  .sort();
const invalidAssets = assets.filter((name) => {
  if(name.endsWith(".jar")) return !/^opanel-[A-Za-z0-9._+-]+\.jar$/.test(name);
  const match = /^opanel-pumpkin-[A-Za-z0-9_-]+-build-(.+)\.(so|dll|dylib)$/.exec(name);
  return !match || match[1] !== version;
});

if(invalidAssets.length > 0) {
  throw new Error(`Invalid release asset names for ${releaseTag}: ${invalidAssets.join(", ")}`);
}
if(!assets.some((name) => name.endsWith(".jar"))) {
  throw new Error(`Release ${releaseTag} does not contain any jar assets`);
}

const matrix = {
  include: assets.map((asset) => ({
    asset,
    downloadUrl: `https://github.com/${releaseRepository}/releases/download/${encodeURIComponent(releaseTag)}/${encodeURIComponent(asset)}`,
  })),
};

if(process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify(matrix)}\n`);
}

console.log(`Prepared ${assets.length} release assets for ${releaseTag}.`);
