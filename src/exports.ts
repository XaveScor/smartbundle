import { extname } from "node:path";

const codeExtensions = new Set([".js", ".mjs", ".jsx", ".ts", ".tsx"]);
const unsupportedCodeExtensions = new Set([".cjs", ".mts", ".cts"]);

export type ExportTarget = string | null | { [condition: string]: ExportTarget };
export type ExportMap = Map<string, ExportTarget>;
export type Format = "es" | "cjs";
export const formatConditions = { es: "import", cjs: "require" } as const;

function isDeclaration(filePath: string) {
  return /\.d\.[cm]?ts$/i.test(filePath);
}

export function isCodeExport(filePath: string) {
  return !isDeclaration(filePath) && codeExtensions.has(extname(filePath).toLowerCase());
}

export function isUnsupportedCodeExport(filePath: string) {
  return !isDeclaration(filePath) && unsupportedCodeExtensions.has(extname(filePath).toLowerCase());
}

export function* exportFiles(
  target: ExportTarget,
  conditions?: ReadonlySet<string>,
): Iterable<string> {
  if (typeof target === "string") {
    yield target;
  } else if (target !== null) {
    for (const [condition, branch] of Object.entries(target)) {
      if (
        conditions &&
        (condition === "import" || condition === "require") &&
        !conditions.has(condition)
      ) {
        continue;
      }
      yield* exportFiles(branch, conditions);
    }
  }
}

export function codeEntries(exports: ExportMap | undefined, format?: Format) {
  const conditions = format && new Set([formatConditions[format]]);
  const entries = new Set<string>();
  for (const target of exports?.values() ?? []) {
    for (const file of exportFiles(target, conditions)) {
      if (isCodeExport(file)) entries.add(file);
    }
  }
  return entries;
}

export function selectExport(
  target: ExportTarget | undefined,
  conditions: ReadonlySet<string>,
): string | null | undefined {
  if (typeof target !== "object" || target === null) return target;
  for (const [condition, branch] of Object.entries(target)) {
    if (condition !== "default" && !conditions.has(condition)) continue;
    const selected = selectExport(branch, conditions);
    if (selected !== undefined) return selected;
  }
}
