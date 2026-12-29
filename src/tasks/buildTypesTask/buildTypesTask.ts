import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { callTypescript } from "./callTypescript.js";
import { okLog } from "../../log.js";
import { getMinVersion } from "../../detectModules.js";
import { type PackageJson } from "../../packageJson.js";
import { type Dirs } from "../../resolveDirs.js";
import { errors } from "../../errors.js";
import { loadTypescript } from "./loadTypescript.js";
import type { Format } from "../../exports.js";

type BuildTypesTaskOption = {
  entrypoints: Record<Format, ReadonlySet<string>>;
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
  const tsEntrypoints = {
    es: [...entrypoints.es].filter((entry) => /\.tsx?$/i.test(entry)),
    cjs: [...entrypoints.cjs].filter((entry) => /\.tsx?$/i.test(entry)),
  };
  if (tsEntrypoints.es.length === 0 && tsEntrypoints.cjs.length === 0) return;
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
  return {
    sourceToEsmDtsMap,
    sourceToCjsDtsMap,
    async write() {
      for (const [fileName, text] of files) {
        await mkdir(dirname(fileName), { recursive: true });
        await writeFile(fileName, text);
      }
      okLog(".d.ts");
    },
  };
}
