import fs from "node:fs";
import { normalizePath } from "vite";
import { resolveTexturePath } from "../scripts/texture-config.js";

const moduleId = "virtual:textures";
const resolvedModuleId = `\0${moduleId}`;

/** @param {Map<string, string>} files */
function buildTextureModules(files) {
  const catalogs = new Map();
  const textureVersions = new Map();
  for(const [version, file] of files) {
    const { items } = JSON.parse(fs.readFileSync(file, "utf8"));
    catalogs.set(version, { items, imports: [] });
    for(const { texture } of items) {
      if(!textureVersions.has(texture)) textureVersions.set(texture, new Set());
      textureVersions.get(texture).add(version);
    }
  }

  // Group by the exact set of versions so each inventory only downloads its own images.
  const groups = Map.groupBy(textureVersions.keys(), (texture) => [...textureVersions.get(texture)].join(","));
  const modules = new Map();
  const references = new Map();
  for(const [versions, textures] of groups) {
    const name = `images${modules.size}`;
    const id = `${moduleId}/${name}`;
    modules.set(id, `export default ${JSON.stringify(textures)};`);
    for(const version of versions.split(",")) {
      catalogs.get(version).imports.push(`import ${name} from "${id}";`);
    }
    for(const [index, texture] of textures.entries()) {
      references.set(texture, `${name}[${index}]`);
    }
  }

  for(const [version, { items, imports }] of catalogs) {
    const entries = items.map(({ id, readable, texture }) => (
      `{id:${JSON.stringify(id)},readable:${JSON.stringify(readable)},texture:${references.get(texture)}}`
    ));
    modules.set(`${moduleId}/${version}`, `${imports.join("\n")}\nexport const items = [${entries.join(",\n")}];`);
  }
  return modules;
}

/**
 * @param {string[]} versions
 * @returns {import("vite").Plugin}
 */
export function texturesPlugin(versions) {
  const files = new Map(versions.map((version) => [version, normalizePath(resolveTexturePath(version))]));
  let modules;

  return {
    name: "textures-plugin",
    resolveId(id) {
      if(id === moduleId || modules?.has(id)) return `\0${id}`;
    },
    load(id) {
      if(id === resolvedModuleId) {
        // In development keep loading individual JSONs without scanning the full catalog.
        if(this.environment.mode === "build") modules ??= buildTextureModules(files);
        const entries = versions.map((version) => {
          const file = modules ? `${moduleId}/${version}` : files.get(version);
          return `${JSON.stringify(version)}: () => import(${JSON.stringify(file)})`;
        });
        return `export const textureLoaders = {\n${entries.join(",\n")}\n};`;
      }
      if(id.startsWith(`${resolvedModuleId}/`)) return modules.get(id.slice(1));
    },
  };
}
