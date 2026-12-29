import { expect } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "../../test-utils.js";
import { loadTypescript } from "./loadTypescript.js";

test("loads the installed TypeScript 7.1 compiler API", async () => {
  const typescript = await loadTypescript(resolve("package.json"));
  expect(typescript.compiler.API).toBeTypeOf("function");
});

test("rejects unsupported versions of the build compiler", async ({ tmpDir }) => {
  for (const version of ["5.9.3", "6.0.3", "7.0.2", "7.2.0"]) {
    const project = join(tmpDir, version);
    const compiler = join(project, "node_modules", "typescript");
    await mkdir(compiler, { recursive: true });
    await writeFile(join(compiler, "package.json"), JSON.stringify({ version }));

    await expect(loadTypescript(join(project, "package.json"))).rejects.toThrow(
      `Unsupported TypeScript version ${version}.`,
    );
  }
});
