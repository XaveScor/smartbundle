import { writeFile } from "node:fs/promises";
import { type PackageJson } from "./packageJson.js";
import { okLog } from "./log.js";
import { type ExportTarget, type Format, isCodeExport, selectExport } from "./exports.js";

export type ExportsObject = {
  mjs?: string;
  dmts?: string;
  dcts?: string;
  cjs?: string;
};

type BuildResult = {
  entries: ReadonlyMap<string, ExportsObject>;
  binsMap: Map<string, string>;
};

function outputTarget(
  target: ExportTarget,
  entries: ReadonlyMap<string, ExportsObject>,
  format?: Format,
): ExportTarget {
  if (target === null) return null;
  if (typeof target === "object") {
    return Object.fromEntries(
      Object.entries(target).map(([condition, branch]) => {
        const branchFormat =
          condition === "import" ? "es" : condition === "require" ? "cjs" : format;
        return [condition, outputTarget(branch, entries, branchFormat)];
      }),
    );
  }

  if (!isCodeExport(target)) return target;
  const { mjs, cjs, dmts, dcts } = entries.get(target) ?? {};
  const esm: ExportTarget = !mjs ? null : dmts ? { types: dmts, default: mjs } : { default: mjs };
  const commonjs: ExportTarget = !cjs
    ? null
    : dcts
      ? { types: dcts, default: cjs }
      : { default: cjs };
  if (format === "es") return esm;
  if (format === "cjs") return commonjs;

  const conditions: Record<string, ExportTarget> = {};
  if (esm) conditions.import = esm;
  if (commonjs) conditions.require = commonjs;
  const types = dcts ?? dmts;
  if (types) conditions.types = types;
  conditions.default = cjs ?? mjs ?? null;
  return conditions;
}

function selectTypes(root: ExportTarget | undefined) {
  for (const condition of ["require", "import"]) {
    const path = selectExport(root, new Set(["types", condition]));
    if (path && /\.d\.[cm]?ts$/i.test(path)) return path;
  }
}

export async function writePackageJson(
  outDir: string,
  parsed: PackageJson,
  { entries, binsMap }: BuildResult,
) {
  const allExports = Object.fromEntries(
    Array.from(parsed.exports ?? [], ([key, value]) => [key, outputTarget(value, entries)]),
  );
  allExports["./package.json"] = "./package.json";

  const bin = binsMap.size > 0 ? Object.fromEntries(binsMap) : undefined;

  const rootExport = allExports["."];
  const rootEsm = selectExport(parsed.exports?.get("."), new Set(["import"]));
  const rootCjs = selectExport(parsed.exports?.get("."), new Set(["require"]));
  const res = {
    name: parsed.name,
    type: "commonjs",
    version: parsed.version,
    bin,
    types: selectTypes(rootExport),
    module: rootEsm ? entries.get(rootEsm)?.mjs : undefined,
    main: rootCjs ? entries.get(rootCjs)?.cjs : undefined,
    description: parsed.description ?? "",
    exports: allExports,
    dependencies: parsed.dependencies ?? undefined,
    optionalDependencies: parsed.optionalDependencies ?? undefined,
    repository: parsed.repository,
    keywords: parsed.keywords,
    author: parsed.author,
    contributors: parsed.contributors,
    license: parsed.license,
    peerDependencies: parsed.peerDependencies,
    engines: parsed.engines,
    browser: parsed.browser,
    funding: parsed.funding,
    os: parsed.os,
    cpu: parsed.cpu,
    maintainers: parsed.maintainers,
    bugs: parsed.bugs,
    sideEffects: parsed.sideEffects,
    unpkg: parsed.unpkg,
    homepage: parsed.homepage,
    devDependencies: parsed.devDependencies,
    peerDependenciesMeta: parsed.peerDependenciesMeta,
  };

  await writeFile(`${outDir}/package.json`, JSON.stringify(res, null, 2));

  okLog("package.json");
}
