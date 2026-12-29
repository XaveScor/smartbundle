import * as path from "node:path";
import { collectModuleSpecifiers, inlineExtensions } from "./inlineExtensions.js";
import type { PackageJson } from "../../packageJson.js";
import { getMinVersion } from "../../detectModules.js";
import { BuildError } from "../../error.js";
import { findTypingsPackages } from "./findTypingsPackages.js";
import { findTypingsNames } from "./findTypingsNames.js";
import type { Dirs } from "../../resolveDirs.js";
import type { TypeScript } from "./loadTypescript.js";
import type { Format } from "../../exports.js";

type BuildTypesOptions = {
  typescript: TypeScript;
  configFile: string;
  dirs: Dirs;
  packageJson: PackageJson;
  tsEntrypoints: Record<Format, string[]>;
};

function isAlias(specifier: string, patterns: string[]) {
  if (specifier.startsWith("#")) return true;
  return patterns.some((pattern) => {
    if (pattern === specifier) return true;
    const [prefix, suffix] = pattern.split("*");
    return (
      suffix !== undefined &&
      specifier.length >= prefix.length + suffix.length &&
      specifier.startsWith(prefix) &&
      specifier.endsWith(suffix)
    );
  });
}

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

  const sources = [...new Set([...tsEntrypoints.es, ...tsEntrypoints.cjs])];
  await using program = await api.createProgram(sources, {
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
  for (const [file, { sourceFileName }] of emit.outputFiles) {
    if (sourceFileName && file.endsWith(".d.ts")) {
      sourceToCjsDtsMap.set(path.normalize(sourceFileName), path.normalize(file));
    }
  }
  const aliasPatterns = Object.keys(config.options.paths ?? {});
  await using aliasResolver = await api.createModuleResolver(config.options);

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
    const aliases = new Map<string, string>();
    if (sourceFileName) {
      const candidates = new Set(
        specifiers.map(({ text }) => text).filter((text) => isAlias(text, aliasPatterns)),
      );
      for (const specifier of candidates) {
        const resolved =
          (await program.getResolvedModule(
            sourceFileName,
            specifier,
            compiler.ModuleKind.ESNext,
          )) ??
          (
            await aliasResolver.resolveModuleName(
              specifier,
              path.dirname(sourceFileName),
              compiler.ModuleKind.ESNext,
            )
          ).resolvedModule;
        const target = resolved && sourceToCjsDtsMap.get(path.normalize(resolved.resolvedFileName));
        if (target) {
          const relative = path.relative(path.dirname(fileName), target).split(path.sep).join("/");
          const modulePath = relative.replace(/\.d\.ts$/, ".js");
          aliases.set(specifier, modulePath.startsWith("../") ? modulePath : `./${modulePath}`);
        } else if (specifier.startsWith("#")) {
          throw new BuildError(
            `Cannot rewrite "${specifier}" in the declarations for ${path.relative(sourceDir, sourceFileName)}: no local declaration was emitted for its target.`,
          );
        }
      }
    }
    const cjs = inlineExtensions(
      text,
      specifiers,
      ".d.ts",
      (candidate) => emittedPaths.has(path.resolve(path.dirname(fileName), candidate)),
      aliases,
    );
    const esm = inlineExtensions(
      text,
      specifiers,
      ".d.mts",
      (candidate) => {
        const target = path.resolve(path.dirname(fileName), candidate);
        return emittedPaths.has(target) || emittedPaths.has(target.replace(/\.d\.mts$/, ".d.ts"));
      },
      aliases,
    );

    files.set(fileName, cjs.content);
    files.set(
      esmPath,
      esm.content.replace(/(\/\/# sourceMappingURL=.*)\.d\.ts\.map$/, "$1.d.mts.map"),
    );
    cjsImports.set(fileName, cjs.imports);
    esmImports.set(esmPath, esm.imports);
    if (sourceFileName) {
      sourceToEsmDtsMap.set(path.normalize(sourceFileName), esmPath);
    }
  }

  function declarationsFor(format: Format, paths: ReadonlyMap<string, string>) {
    return tsEntrypoints[format].map((entrypoint) => {
      const result = paths.get(entrypoint);
      if (!result) {
        throw new BuildError(
          `TypeScript did not emit a declaration for ${path.relative(sourceDir, entrypoint)}.`,
        );
      }
      return result;
    });
  }

  const esmEntrypoints = declarationsFor("es", sourceToEsmDtsMap);
  const cjsEntrypoints = declarationsFor("cjs", sourceToCjsDtsMap);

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
