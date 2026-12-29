import { expect } from "vitest";
import { join } from "node:path";
import { readFile, stat } from "node:fs/promises";
import { test } from "../test-utils.js";
import { BuildError } from "../error.js";
import { binsTask } from "./binsTask.js";

test("fails when a bin output chunk is missing", async ({ tmpDir }) => {
  await expect(
    binsTask({
      buildOutput: [],
      bins: new Map([["cli", join(tmpDir, "source", "cli.ts")]]),
      outBinsDir: join(tmpDir, "__bin__"),
      outDir: tmpDir,
    }),
  ).rejects.toEqual(new BuildError("Cannot find output chunks for bins: cli"));
});

test("writes an executable wrapper for each bin sharing a source", async ({ tmpDir }) => {
  const source = join(tmpDir, "source", "cli.ts");
  const outBinsDir = join(tmpDir, "__bin__");

  await binsTask({
    buildOutput: [
      {
        facadeModuleId: source,
        fileName: "__compiled__/esm/cli.mjs",
      } as never,
    ],
    bins: new Map([
      ["cli", source],
      ["alias", source],
    ]),
    outBinsDir,
    outDir: tmpDir,
  });

  for (const name of ["cli", "alias"]) {
    const wrapper = join(outBinsDir, `${name}.js`);
    expect((await stat(wrapper)).mode & 0o777).toBe(0o755);
    expect(await readFile(wrapper, "utf8")).toContain('import("../__compiled__/esm/cli.mjs")');
  }
});
