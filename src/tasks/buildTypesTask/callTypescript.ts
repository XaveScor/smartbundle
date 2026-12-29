import * as path from "node:path";
import { collectModuleSpecifiers, inlineExtensions } from "./inlineExtensions.js";
import type { PackageJson } from "../../packageJson.js";
import { getMinVersion } from "../../detectModules.js";
import { BuildError } from "../../error.js";
import { findTypingsPackages } from "./findTypingsPackages.js";
import { findTypingsNames } from "./findTypingsNames.js";
import type { Dirs } from "../../resolveDirs.js";
import type { TypeScript } from "./loadTypescript.js";

type BuildTypesOptions = {
  typescript: TypeScript;
  configFile: string;
  dirs: Dirs;
  packageJson: PackageJson;
  tsEntrypoints: string[];
};

export async function callTypescript({
  typescript,
  configFile,
  dirs,
  packageJson,
  tsEntrypoints,
}: BuildTypesOptions) {
  const { sourceDir, esmOutDir, cjsOutDir } = dirs;
  const { compiler } = typescript;
  await using api = new compiler.API({ cwd: sourceDir });
  const config = await api.parseConfigFile(configFile);
  // SmartBundle uses the entrypoints in package.json, independent of tsconfig's file list.
  const configErrors = config.errors.filter(({ code }) => code !== 18002 && code !== 18003);
  if (configErrors.length > 0) {
    throw new BuildError(
      `Cannot read tsconfig.json:\n${compiler.formatDiagnostics(configErrors, api)}`,
    );
  }
  if (!config.options.verbatimModuleSyntax) {
    throw new Error(
      "verbatimModuleSyntax should be enabled in tsconfig.json. Read https://github.com/XaveScor/smartbundle/issues/131 for more explanation.",
    );
  }

  await using program = await api.createProgram(tsEntrypoints, {
    ...config.options,
    declaration: true,
    emitDeclarationOnly: true,
    strict: false,
    strictNullChecks: false,
    strictFunctionTypes: false,
    strictPropertyInitialization: false,
    skipLibCheck: true,
    skipDefaultLibCheck: true,
    rootDir: sourceDir,
    outDir: cjsOutDir,
    declarationDir: cjsOutDir,
    noEmit: false,
  });
  const programDiagnostics = await program.getProgramDiagnostics();
  if (programDiagnostics.some(({ category }) => category === compiler.DiagnosticCategory.Error)) {
    throw new BuildError(
      `TypeScript declaration emit failed:\n${compiler.formatDiagnostics(programDiagnostics, program)}`,
    );
  }
  const emit = await program.emitToString(compiler.EmitOnly.OnlyDts);
  if (emit.emitSkipped) {
    throw new BuildError(
      `TypeScript declaration emit failed:\n${compiler.formatDiagnostics(emit.diagnostics, program)}`,
    );
  }

  const sourceToCjsDtsMap = new Map<string, string>();
  const sourceToEsmDtsMap = new Map<string, string>();
  const cjsImports = new Map<string, string[]>();
  const esmImports = new Map<string, string[]>();
  const files = new Map<string, string>();
  const emittedPaths = new Set([...emit.outputFiles.keys()].map(path.normalize));

  for (const [emittedPath, { text, sourceFileName }] of emit.outputFiles) {
    const fileName = path.normalize(emittedPath);
    if (!/\.d\.[cm]?ts(?:\.map)?$/.test(fileName)) continue;
    const esmPath = path
      .join(esmOutDir, path.relative(cjsOutDir, fileName))
      .replace(/\.d\.ts(?=(?:\.map)?$)/, ".d.mts");

    if (!fileName.endsWith(".d.ts")) {
      files.set(fileName, text);
      if (fileName.endsWith(".d.ts.map")) {
        const sourceMap = JSON.parse(text);
        sourceMap.file = path.basename(esmPath, ".map");
        files.set(esmPath, JSON.stringify(sourceMap));
      } else {
        files.set(esmPath, text);
      }
      continue;
    }

    await using declaration = await api.createSourceFile(fileName, text);
    const specifiers = collectModuleSpecifiers(declaration.sourceFile, typescript);
    const cjs = inlineExtensions(text, specifiers, ".d.ts", (candidate) =>
      emittedPaths.has(path.resolve(path.dirname(fileName), candidate)),
    );
    const esm = inlineExtensions(text, specifiers, ".d.mts", (candidate) => {
      const target = path.resolve(path.dirname(fileName), candidate);
      return emittedPaths.has(target) || emittedPaths.has(target.replace(/\.d\.mts$/, ".d.ts"));
    });

    files.set(fileName, cjs.content);
    files.set(
      esmPath,
      esm.content.replace(/(\/\/# sourceMappingURL=.*)\.d\.ts\.map$/, "$1.d.mts.map"),
    );
    cjsImports.set(fileName, cjs.imports);
    esmImports.set(esmPath, esm.imports);
    if (sourceFileName) {
      sourceToCjsDtsMap.set(path.normalize(sourceFileName), fileName);
      sourceToEsmDtsMap.set(path.normalize(sourceFileName), esmPath);
    }
  }

  const cjsEntrypoints: string[] = [];
  const esmEntrypoints: string[] = [];
  for (const entrypoint of tsEntrypoints) {
    const cjs = sourceToCjsDtsMap.get(entrypoint);
    const esm = sourceToEsmDtsMap.get(entrypoint);
    if (!cjs || !esm) {
      throw new BuildError(
        `TypeScript did not emit a declaration for ${path.relative(sourceDir, entrypoint)}.`,
      );
    }
    cjsEntrypoints.push(cjs);
    esmEntrypoints.push(esm);
  }

  const { missingTypings, existingTypingPackages } = await findTypingsPackages(
    api,
    compiler,
    sourceDir,
    new Map([
      [compiler.ModuleKind.ESNext, findTypingsNames(esmImports, esmEntrypoints, ".d.mts")],
      [compiler.ModuleKind.CommonJS, findTypingsNames(cjsImports, cjsEntrypoints, ".d.ts")],
    ]),
  );
  for (const lib of existingTypingPackages) {
    if (getMinVersion(packageJson, lib, ["optionalDependencies", "devDependencies"]) == null) {
      missingTypings.add(lib);
    }
  }
  if (missingTypings.size > 0) {
    const libsList = [...missingTypings].map((name) => `"${name}"`).join(", ");
    throw new BuildError(
      `The typings won't installed in bundled package: ${libsList}. Please install them into dependencies or peerDependencies.`,
    );
  }

  return { sourceToCjsDtsMap, sourceToEsmDtsMap, files };
}
