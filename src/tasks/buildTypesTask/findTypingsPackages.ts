import * as path from "node:path";
import * as fs from "node:fs";
import type { API, ResolutionMode } from "typescript/async";
import type { TypeScript } from "./loadTypescript.js";

function findPackageNameForResolvedFile(resolvedFileName: string, sourceDir: string) {
  let currentDir = path.dirname(resolvedFileName);
  const sourcePackageJsonPath = path.join(sourceDir, "package.json");

  while (true) {
    const packageJsonPath = path.join(currentDir, "package.json");
    if (fs.existsSync(packageJsonPath)) {
      if (packageJsonPath === sourcePackageJsonPath) return null;
      try {
        const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
        return typeof packageJson.name === "string" ? packageJson.name : null;
      } catch {
        return null;
      }
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) return null;
    currentDir = parentDir;
  }
}

export async function findTypingsPackages(
  api: API,
  compiler: TypeScript["compiler"],
  sourceDir: string,
  packagesByMode: ReadonlyMap<ResolutionMode, ReadonlySet<string>>,
) {
  const missingTypings = new Set<string>();
  const existingTypingPackages = new Set<string>();
  if (packagesByMode.values().every((packages) => packages.size === 0)) {
    return { missingTypings, existingTypingPackages };
  }

  await using resolver = await api.createModuleResolver({
    module: compiler.ModuleKind.NodeNext,
    moduleResolution: compiler.ModuleResolutionKind.NodeNext,
  });
  const requests = packagesByMode.entries().flatMap(([mode, packages]) =>
    packages.values().map(async (specifier) => ({
      specifier,
      resolved: (await resolver.resolveModuleName(specifier, sourceDir, mode)).resolvedModule,
    })),
  );

  for (const { specifier, resolved } of await Promise.all(requests)) {
    const name =
      resolved &&
      (resolved.packageId?.name ??
        findPackageNameForResolvedFile(resolved.resolvedFileName, sourceDir));
    if (name) {
      existingTypingPackages.add(name);
    } else {
      missingTypings.add(specifier);
    }
  }

  return { missingTypings, existingTypingPackages };
}
