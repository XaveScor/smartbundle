import { dirname, resolve } from "node:path";
import type { DeclarationExtension } from "./inlineExtensions.js";

export function findTypingsNames(
  declarations: ReadonlyMap<string, readonly string[]>,
  entrypoints: Iterable<string>,
  extension: DeclarationExtension,
) {
  const packages = new Set<string>();
  const visited = new Set<string>();
  const pending = [...entrypoints].reverse();

  while (pending.length > 0) {
    const file = pending.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);

    for (const specifier of declarations.get(file) ?? []) {
      if (specifier.startsWith(".")) {
        const declaration = specifier.replace(/\.[cm]?js$/, extension);
        pending.push(resolve(dirname(file), declaration));
      } else {
        packages.add(specifier);
      }
    }
  }

  return packages;
}
