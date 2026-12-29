import { expect } from "vitest";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { test } from "../test-utils.js";
import { BuildError } from "../error.js";
import { jsFilesTask } from "./jsFilesTask.js";

test("fails when an entrypoint output chunk is missing", async ({ tmpDir }) => {
  const entrypoint = join(tmpDir, "index.ts");
  await writeFile(entrypoint, "");
  const entries = new Set(["./index.ts"]);

  await expect(
    jsFilesTask({
      buildOutput: [],
      entries: { es: entries, cjs: entries },
      exports: new Map([[".", "./index.ts"]]),
      sourceDir: tmpDir,
      outDir: tmpDir,
    }),
  ).rejects.toEqual(new BuildError(`Cannot find the ESM output chunk for ${entrypoint}`));
});
