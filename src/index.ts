import { join, relative } from "node:path";
import { mkdir, rm } from "node:fs/promises";
import { parsePackageJson } from "./packageJson.js";
import { type ExportsObject, writePackageJson } from "./writePackageJson.js";
import { resolveDirs } from "./resolveDirs.js";
import { createViteConfig } from "./createViteConfig.js";
import { copyStaticFilesTask, createCopyManifest } from "./tasks/copyStaticFilesTask.js";
import { prepareBuildTypesTask } from "./tasks/buildTypesTask/buildTypesTask.js";
import { BuildError } from "./error.js";
import { jsFilesTask, packageRelativePath } from "./tasks/jsFilesTask.js";
import { binsTask } from "./tasks/binsTask.js";
import { detectModules } from "./detectModules.js";
import { disableLog, lineLog, log } from "./log.js";
import { runSettled, type Task } from "./pipeline.js";
import { type BuildArgs } from "./buildArgs.js";
import { viteTask } from "./tasks/viteTask.js";
import { promiseSettledResultErrors } from "./promiseSettledResultErrors.js";
import { PrettyError } from "./PrettyErrors.js";
import { codeEntries, exportFiles, isCodeExport, type ExportMap, type Format } from "./exports.js";
import type { Rolldown } from "vite";

export async function defineViteConfig(args: BuildArgs = {}) {
  disableLog();
  const dirs = resolveDirs(args);
  const { sourceDir, packagePath } = dirs;

  const packageJson = await parsePackageJson({ sourceDir, packagePath, outputDir: dirs.outDir });

  if (Array.isArray(packageJson)) {
    console.error(packageJson);
    throw new Error("Failed to parse package.json");
  }

  const modulesResult = await detectModules(packageJson, dirs);
  if (modulesResult.error) {
    return { error: true, errors: modulesResult.errors };
  }
  const { modules } = modulesResult;
  const { viteConfig } = createViteConfig({
    dirs,
    packageJson,
    modules,
    test: true,
  });

  return viteConfig;
}

type RunResult =
  | {
      error: false;
    }
  | {
      error: true;
      errors: Array<string | PrettyError>;
    };

export async function run(args: BuildArgs): Promise<RunResult> {
  const dirs = resolveDirs(args);
  const { sourceDir, outDir, packagePath, outBinsDir } = dirs;

  const packageJson = await parsePackageJson({ sourceDir, packagePath, outputDir: outDir });

  if (Array.isArray(packageJson)) {
    return { error: true, errors: packageJson };
  }

  const modulesResult = await detectModules(packageJson, dirs);
  if (modulesResult.error) {
    return { error: true, errors: modulesResult.errors };
  }
  const { modules } = modulesResult;
  const exports: ExportMap = packageJson.exports ?? new Map();
  const es = codeEntries(exports, "es");
  const cjs = codeEntries(exports, "cjs");
  const sources = es.union(cjs);
  const rawExports = new Set(
    exports
      .values()
      .flatMap((target) => exportFiles(target))
      .filter((file) => !isCodeExport(file)),
  );
  let copyManifest;
  let buildTypes;
  try {
    copyManifest = await createCopyManifest(dirs, packageJson, rawExports);
    buildTypes = await prepareBuildTypesTask({
      entrypoints: {
        es: new Set(es.values().map((file) => join(sourceDir, file))),
        cjs: new Set(cjs.values().map((file) => join(sourceDir, file))),
      },
      dirs,
      packageJson,
    });
  } catch (error) {
    const message =
      error instanceof BuildError
        ? error.error
        : error instanceof Error
          ? error.message
          : String(error);
    return { error: true, errors: [message] };
  }

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const tasks: Task<unknown>[] = [];
  if (buildTypes) tasks.push(buildTypes.write);

  const entries = new Map<string, ExportsObject>();
  let binsMap = new Map<string, string>();
  if (sources.size > 0 || packageJson.bin?.size) {
    tasks.push(async () => {
      // A source used only by `import` may use syntax that CJS cannot represent.
      const builds: Array<{ formats: Format[]; entries: Set<string> }> =
        es.size === cjs.size && es.isSubsetOf(cjs)
          ? [{ formats: ["es", "cjs"], entries: es }]
          : [
              { formats: ["es"], entries: es },
              { formats: ["cjs"], entries: cjs },
            ];
      const buildOutput: Rolldown.OutputChunk[] = [];
      for (const { formats, entries } of builds) {
        if (entries.size === 0 && !packageJson.bin?.size) continue;
        const { viteConfig } = createViteConfig({ dirs, packageJson, modules, formats, entries });
        buildOutput.push(...(await viteTask({ viteConfig, dirs, packageJson })));
      }
      const compiled = await jsFilesTask({
        buildOutput,
        entries: { es, cjs },
        exports,
        sourceDir,
        outDir,
      });
      for (const file of sources) {
        const source = join(sourceDir, file);
        const dmts = es.has(file) ? buildTypes?.sourceToEsmDtsMap.get(source) : undefined;
        const dcts = cjs.has(file) ? buildTypes?.sourceToCjsDtsMap.get(source) : undefined;
        entries.set(file, {
          mjs: compiled.es.get(file),
          cjs: compiled.cjs.get(file),
          dmts: dmts && packageRelativePath(outDir, dmts),
          dcts: dcts && packageRelativePath(outDir, dcts),
        });
      }
      const bins = new Map(
        packageJson.bin?.entries().map(([name, file]) => [name, join(sourceDir, file)]),
      );
      const builtBins = await binsTask({ outBinsDir, bins, buildOutput, outDir });
      binsMap = new Map(builtBins.entries().map(([file, name]) => [name, file]));
    });
  }

  const tasksRes = await runSettled(args, tasks);

  const errors = promiseSettledResultErrors(tasksRes).map((res) => {
    if (res instanceof PrettyError) {
      return res;
    }

    if (res instanceof BuildError) {
      return res.error;
    }

    return res instanceof Error ? res.message : String(res);
  });

  if (errors.length > 0) {
    return { error: true, errors };
  }

  const copyResults = await runSettled(args, [() => copyStaticFilesTask(copyManifest)]);
  const copyErrors = promiseSettledResultErrors(copyResults).map((error) =>
    error instanceof Error ? error.message : String(error),
  );
  if (copyErrors.length > 0) {
    return { error: true, errors: copyErrors };
  }

  await writePackageJson(outDir, packageJson, {
    entries,
    binsMap,
  });

  lineLog();
  log(`Build finished: ./${relative(sourceDir, outDir)}`);
  return { error: false };
}
