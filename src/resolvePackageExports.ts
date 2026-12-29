import { lstat, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { escape, glob } from "glob";
import { BuildError } from "./error.js";
import { errors } from "./errors.js";
import {
  exportFiles,
  isUnsupportedCodeExport,
  type ExportMap,
  type ExportTarget,
} from "./exports.js";

export function isInside(baseDir: string, filePath: string) {
  const relativePath = relative(baseDir, filePath);
  return (
    relativePath !== "" &&
    relativePath !== ".." &&
    !relativePath.startsWith(`..${sep}`) &&
    !isAbsolute(relativePath)
  );
}

export function isPackagePath(path: string) {
  return (
    path.startsWith("./") &&
    !/[\\%*]/.test(path) &&
    path
      .slice(2)
      .split("/")
      .every(
        (segment) =>
          segment !== "" &&
          segment !== "." &&
          segment !== ".." &&
          segment.toLowerCase() !== "node_modules",
      )
  );
}

function isExportKey(key: string) {
  return key === "." || (key !== "./package.json" && isPackagePath(key));
}

function wildcard(path: string) {
  const [prefix, suffix, extra] = path.split("*");
  return suffix !== undefined && extra === undefined && isPackagePath(`${prefix}x${suffix}`)
    ? { prefix, suffix }
    : undefined;
}

function matchWildcard(path: string, { prefix, suffix }: NonNullable<ReturnType<typeof wildcard>>) {
  if (
    path.length > prefix.length + suffix.length &&
    path.startsWith(prefix) &&
    path.endsWith(suffix)
  ) {
    return path.slice(prefix.length, path.length - suffix.length);
  }
}

export function matchingWildcardSubpaths(
  sourceExports: Record<string, ExportTarget>,
  file: string,
) {
  const subpaths = new Set<string>();
  for (const [key, target] of Object.entries(sourceExports)) {
    if (!key.includes("*")) continue;
    for (const branch of exportFiles(target)) {
      const pattern = wildcard(branch);
      const capture = pattern && matchWildcard(file, pattern);
      if (!capture) continue;
      const subpath = key.replace("*", () => capture);
      if (isExportKey(subpath)) subpaths.add(subpath);
    }
  }
  return subpaths;
}

function replaceWildcard(target: ExportTarget, capture: string): ExportTarget {
  if (typeof target === "string") return target.replace("*", () => capture);
  if (target === null) return null;
  return Object.fromEntries(
    Object.entries(target).map(([condition, branch]) => [
      condition,
      replaceWildcard(branch, capture),
    ]),
  );
}

function validateConditions(target: ExportTarget) {
  if (target === null || typeof target !== "object") return;
  for (const [condition, branch] of Object.entries(target)) {
    if (!condition || condition.startsWith(".") || /^(?:0|[1-9]\d*)$/.test(condition)) {
      throw new BuildError(errors.exportsInvalid);
    }
    validateConditions(branch);
  }
}

export async function resolvePackageExports(
  input: ExportTarget,
  sourceDir: string,
  outputDir?: string,
): Promise<{ sourceExports: Record<string, ExportTarget>; exports: ExportMap }> {
  const sourceExports =
    input !== null &&
    typeof input === "object" &&
    Object.keys(input).some((key) => key.startsWith("."))
      ? input
      : { ".": input };
  const realSourceDir = await realpath(sourceDir);
  const outRelative =
    outputDir && isInside(sourceDir, outputDir)
      ? relative(sourceDir, outputDir).split(sep).join("/")
      : undefined;
  const exact: ExportMap = new Map();
  const patterns = [];
  const matches = new Set<string>();
  const filesByDirectory = new Map<string, string[]>();

  for (const [key, target] of Object.entries(sourceExports)) {
    validateConditions(target);
    if (isExportKey(key)) {
      exact.set(key, target);
      continue;
    }

    const pattern = wildcard(key);
    if (!pattern) throw new BuildError(errors.exportsInvalid);
    patterns.push({ ...pattern, key, target });
    for (const file of new Set(exportFiles(target))) {
      const filePattern = wildcard(file);
      if (!filePattern) throw new BuildError(errors.exportsInvalid);
      if (isUnsupportedCodeExport(file)) throw new BuildError(errors.exportsUnsupportedExtension);
      const base = filePattern.prefix.slice(0, filePattern.prefix.lastIndexOf("/") + 1);
      let paths = filesByDirectory.get(base);
      if (!paths) {
        paths = await glob(`${escape(base)}**/*`, {
          cwd: sourceDir,
          dot: true,
          nodir: true,
          posix: true,
          follow: false,
          ignore: [
            "**/node_modules/**",
            "**/.git/**",
            ...(outRelative ? [`${escape(outRelative)}/**`] : []),
          ],
        });
        filesByDirectory.set(base, paths);
      }
      let found = false;
      for (const path of paths) {
        const candidate = `./${path}`;
        const capture = matchWildcard(candidate, filePattern);
        if (!capture || !isPackagePath(candidate)) continue;
        const subpath = `${pattern.prefix}${capture}${pattern.suffix}`;
        if (!isExportKey(subpath)) continue;
        found = true;
        matches.add(subpath);
      }
      if (!found)
        throw new BuildError(`${errors.exportsInvalid} No files match "${file}" for "${key}".`);
    }
  }

  // Exact entries win; competing patterns use the same specificity ordering as Node.
  patterns.sort((a, b) => b.prefix.length - a.prefix.length || b.key.length - a.key.length);
  const targets = new Map(exact);
  for (const name of [...matches].sort()) {
    if (exact.has(name)) continue;
    for (const pattern of patterns) {
      const capture = matchWildcard(name, pattern);
      if (capture) {
        targets.set(name, replaceWildcard(pattern.target, capture));
        break;
      }
    }
  }

  const files = new Set(targets.values().flatMap((target) => exportFiles(target)));
  for (const file of files) {
    if (isUnsupportedCodeExport(file)) throw new BuildError(errors.exportsUnsupportedExtension);
    const absolute = resolve(sourceDir, file);
    if (
      !isPackagePath(file) ||
      (outputDir && (absolute === outputDir || isInside(outputDir, absolute)))
    ) {
      throw new BuildError(errors.exportsInvalid);
    }
    const stat = await lstat(absolute).catch(() => undefined);
    const realFile = await realpath(absolute).catch(() => undefined);
    if (!stat?.isFile() || !realFile || !isInside(realSourceDir, realFile)) {
      // Keep the existing diagnostic for invalid literal paths.
      if (patterns.length === 0) throw new BuildError(errors.exportsInvalid);
      throw new BuildError(`${errors.exportsInvalid} Missing or invalid export target "${file}".`);
    }
  }
  return { sourceExports, exports: targets };
}
