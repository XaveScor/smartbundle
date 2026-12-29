import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { callTypescript } from "./callTypescript.js";
import { reverseMap } from "../utils.js";
import { okLog } from "../../log.js";
import { getMinVersion } from "../../detectModules.js";
import { type PackageJson } from "../../packageJson.js";
import { type Dirs } from "../../resolveDirs.js";
import { errors } from "../../errors.js";
import { loadTypescript } from "./loadTypescript.js";

type BuildTypesTaskOption = {
  entrypoints: Map<string, string>;
  dirs: Dirs;
  packageJson: PackageJson;
};

function findConfigFile(sourceDir: string): string | undefined {
  let dir = sourceDir;
  while (true) {
    const config = join(dir, "tsconfig.json");
    if (existsSync(config)) return config;
    const parent = dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

export async function prepareBuildTypesTask({
  entrypoints,
  dirs,
  packageJson,
}: BuildTypesTaskOption) {
  const tsEntrypoints = [...entrypoints.values()].filter(
    (entry) => entry.endsWith(".ts") || entry.endsWith(".tsx"),
  );
  if (tsEntrypoints.length === 0) return;
  if (!getMinVersion(packageJson, "typescript", [])) {
    throw new Error(errors.typescriptNotFound);
  }
  const typescript = await loadTypescript(dirs.packagePath);
  const configFile = findConfigFile(dirs.sourceDir);
  if (!configFile) {
    throw new Error(
      "Cannot find a tsconfig.json file. You should declare it. Please, read the https://github.com/XaveScor/smartbundle/issues/131 for more information",
    );
  }

  const { sourceToCjsDtsMap, sourceToEsmDtsMap, files } = await callTypescript({
    typescript,
    configFile,
    dirs,
    packageJson,
    tsEntrypoints,
  });
  const reversedEntrypoints = reverseMap(entrypoints);
  const entrypointToEsDtsMap = new Map<string, string>();
  const entrypointToCjsDtsMap = new Map<string, string>();

  for (const [source, dts] of sourceToEsmDtsMap) {
    for (const entrypoint of reversedEntrypoints.get(source) ?? []) {
      entrypointToEsDtsMap.set(entrypoint, dts);
    }
  }
  for (const [source, dts] of sourceToCjsDtsMap) {
    for (const entrypoint of reversedEntrypoints.get(source) ?? []) {
      entrypointToCjsDtsMap.set(entrypoint, dts);
    }
  }

  return {
    entrypointToEsDtsMap,
    entrypointToCjsDtsMap,
    async write() {
      for (const [fileName, text] of files) {
        await mkdir(dirname(fileName), { recursive: true });
        await writeFile(fileName, text);
      }
      okLog(".d.ts");
    },
  };
}
