import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import semver from "semver";
import { errors, typescriptBuildRange } from "../../errors.js";
import { okLog } from "../../log.js";

export type TypeScript = {
  compiler: typeof import("typescript/async");
  ast: typeof import("typescript/ast");
  syntax: typeof import("typescript/ast/is");
};

export async function loadTypescript(packagePath: string): Promise<TypeScript> {
  const projectRequire = createRequire(packagePath);
  let version: string;
  try {
    ({ version } = projectRequire("typescript/package.json"));
  } catch (error) {
    throw new Error(errors.typescriptNotFound, { cause: error });
  }

  if (!semver.satisfies(version, typescriptBuildRange)) {
    throw new Error(`Unsupported TypeScript version ${version}. ${errors.typescriptNotFound}`);
  }

  const [compiler, ast, syntax] = await Promise.all([
    import(pathToFileURL(projectRequire.resolve("typescript/async")).href),
    import(pathToFileURL(projectRequire.resolve("typescript/ast")).href),
    import(pathToFileURL(projectRequire.resolve("typescript/ast/is")).href),
  ]);
  okLog("typescript, version:", version);
  return { compiler, ast, syntax };
}
