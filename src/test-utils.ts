import { dirname, relative, resolve, sep } from "node:path";
import { expect } from "vitest";
import type { Directory } from "vitest-directory-snapshot";

export { test } from "vitest-directory-snapshot";

const projectRoot = resolve(import.meta.dirname, "..");

export function expectBuildSnapshot(directory: Directory, name: string) {
  return expect(directory).toMatchDirSnapshot(name, {
    transform({ path, content }) {
      if (!path.startsWith("__compiled__/") || !/\.m?js\.map$/.test(path)) return content;

      // Source maps refer to sources relative to the temporary output directory.
      const sourceMap = JSON.parse(content) as { sources: string[] };
      const mapDirectory = resolve(directory, dirname(path));
      sourceMap.sources = sourceMap.sources.map((source) =>
        relative(projectRoot, resolve(mapDirectory, source)).split(sep).join("/"),
      );
      return JSON.stringify(sourceMap);
    },
  });
}
