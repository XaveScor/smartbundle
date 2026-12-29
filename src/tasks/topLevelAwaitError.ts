import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { join, posix } from "node:path";
import type { Rolldown } from "vite";
import { isCodeExport } from "../exports.js";
import type { PackageJson } from "../packageJson.js";
import type { Dirs } from "../resolveDirs.js";
import { isInside, isPackagePath, matchingWildcardSubpaths } from "../resolvePackageExports.js";
import { packageRelativePath } from "./jsFilesTask.js";

function suggestEntry(sourceDir: string, source: string, packageJson: PackageJson) {
  const { dir, ext } = posix.parse(source);
  const exports = packageJson.sourceExports ?? {};
  for (let index = 1; ; index++) {
    const name = index === 1 ? "async" : `async-${index}`;
    const file = `${dir}/${name}${ext}`;
    if (existsSync(join(sourceDir, file))) continue;

    // Override matching wildcards so they cannot pull the new file back into CommonJS.
    const keys = matchingWildcardSubpaths(exports, file);
    if (!keys.size) keys.add(`./${name}`);
    if (keys.values().some((key) => packageJson.exports?.has(key))) continue;

    const suggested = { ...exports };
    for (const key of keys) suggested[key] = { import: file };
    return { file, example: { name: packageJson.name, exports: suggested } };
  }
}

export async function formatTopLevelAwaitError(
  errors: Rolldown.RolldownError[],
  { sourceDir, packagePath }: Dirs,
  packageJson: PackageJson,
) {
  const root = await realpath(sourceDir).catch(() => sourceDir);
  let source: string | undefined;
  const locations: string[] = [];
  for (const { loc, id, frame, message } of errors) {
    const path = loc?.file ?? id;
    const file = path && isInside(root, path) ? packageRelativePath(root, path) : path;
    if (file && isPackagePath(file) && isCodeExport(file)) source ??= file;
    const location = file && loc ? `${file}:${loc.line}:${loc.column + 1}` : (file ?? message);
    locations.push(frame ? `${location}\n${frame}` : location);
  }
  const { file, example } = suggestEntry(root, source ?? "./index.js", packageJson);
  return [
    "Top-level await is not supported in CommonJS (CJS).",
    ...locations,
    `Move the code that uses top-level await to "${file}" and expose it only through the "import" condition.\n` +
      `Make sure no CommonJS entry point imports or re-exports this file, even indirectly.`,
    `For example, update "exports" in ${packageRelativePath(sourceDir, packagePath)} and keep the other fields unchanged:`,
    JSON.stringify(example, null, 2),
  ].join("\n\n");
}
