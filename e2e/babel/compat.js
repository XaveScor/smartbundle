import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

export function testCompatibility(sourceDir, runners) {
  for (const [api, run] of Object.entries(runners)) {
    test(`${api} SmartBundle API transforms with the installed Babel`, async () => {
      const manifest = JSON.parse(await readFile(join(sourceDir, "package.json"), "utf8"));
      const expectedVersion = manifest.devDependencies["@babel/core"];
      const outputDir = join(sourceDir, "dist", api);
      const result = await run({ sourceDir, outputDir });
      assert.equal(result.error, false, result.error ? String(result.errors) : undefined);

      const outputManifest = JSON.parse(await readFile(join(outputDir, "package.json"), "utf8"));
      const esmPath = join(outputDir, outputManifest.module);
      const cjsPath = join(outputDir, outputManifest.main);
      const esm = await import(pathToFileURL(esmPath).href);
      const cjs = createRequire(import.meta.url)(cjsPath);

      for (const output of [esm, cjs]) {
        assert.equal(output.value, "transformed by Babel");
        assert.equal(output.babelVersion, expectedVersion);
      }

      for (const outputPath of [esmPath, cjsPath]) {
        const code = await readFile(outputPath, "utf8");
        assert.ok(!code.includes("BABEL_SENTINEL"));
        const map = JSON.parse(await readFile(`${outputPath}.map`, "utf8"));
        assert.equal(map.version, 3);
        assert.ok(map.mappings.length > 0);
        assert.ok(map.sources.some((source) => source.endsWith("index.js")));
        assert.ok(map.sourcesContent.some((source) => source?.includes("BABEL_SENTINEL")));
      }
    });
  }
}
