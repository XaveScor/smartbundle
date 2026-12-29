import type { Rolldown } from "vite";
import { join, normalize, relative, sep } from "node:path";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { okLog } from "../log.js";
import { BuildError } from "../error.js";
import { selectExport, type ExportMap, type Format } from "../exports.js";

type JsFilesTaskOption = {
  buildOutput: Rolldown.OutputChunk[];
  entries: Record<Format, ReadonlySet<string>>;
  exports: ExportMap;
  sourceDir: string;
  outDir: string;
};

export function packageRelativePath(from: string, to: string) {
  return "./" + relative(from, to).split(sep).join("/");
}

export async function jsFilesTask({
  buildOutput,
  entries,
  exports,
  sourceDir,
  outDir,
}: JsFilesTaskOption) {
  const chunks = {
    es: new Map<string, Rolldown.OutputChunk>(),
    cjs: new Map<string, Rolldown.OutputChunk>(),
  };
  for (const chunk of buildOutput) {
    if (!chunk.isEntry || chunk.facadeModuleId === null) continue;
    const format = chunk.fileName.endsWith(".mjs") ? "es" : "cjs";
    chunks[format].set(normalize(chunk.facadeModuleId), chunk);
  }

  const compiled = { es: new Map<string, string>(), cjs: new Map<string, string>() };
  const withDefault = new Set<string>();
  for (const format of ["es", "cjs"] as const) {
    for (const file of entries[format]) {
      const source = join(sourceDir, file);
      const chunk = chunks[format].get(source) ?? chunks[format].get(await realpath(source));
      if (!chunk) {
        const label = format === "es" ? "ESM" : "CommonJS";
        throw new BuildError(`Cannot find the ${label} output chunk for ${source}`);
      }
      compiled[format].set(file, "./" + chunk.fileName.split(sep).join("/"));
      if (format === "es" && chunk.exports.includes("default")) withDefault.add(file);
    }
  }

  for (const [name, target] of exports) {
    const esmSource = selectExport(target, new Set(["import"]));
    const cjsSource = selectExport(target, new Set(["require"]));
    const esmFile = esmSource && compiled.es.get(esmSource);
    const cjsFile = cjsSource && compiled.cjs.get(cjsSource);
    if (!esmFile && !cjsFile) continue;

    const entryDir = join(outDir, name);
    await mkdir(entryDir, { recursive: true });
    if (esmSource && esmFile) {
      const path = JSON.stringify(packageRelativePath(entryDir, join(outDir, esmFile)));
      let content = `export * from ${path};\n`;
      if (withDefault.has(esmSource))
        content += `import Default from ${path};\nexport default Default;\n`;
      await writeFile(join(entryDir, "index.mjs"), content);
    }
    if (cjsFile) {
      const path = JSON.stringify(packageRelativePath(entryDir, join(outDir, cjsFile)));
      await writeFile(join(entryDir, "index.js"), `module.exports = require(${path});\n`);
      // Compatibility with TypeScript's legacy node10 module resolution.
      await writeFile(join(entryDir, "index.d.ts"), `export * from ${path};\n`);
    }
  }

  okLog("no-exports compat layer");
  return compiled;
}
