import { describe, expect } from "vitest";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "zx";
import { test } from "./test-utils.js";
import { resolveDep } from "./resolveDep.js";

const fixture4 = "4-babel-support";
const fixture179 = "179-babel-8-support";

async function resolveFixtureBabel(tmpDir: string, fixture: string) {
  const dir = join(tmpDir, fixture);
  await mkdir(dir);
  for (const file of ["package.json", "pnpm-lock.yaml"]) {
    await copyFile(join(import.meta.dirname, "fixtures", fixture, file), join(dir, file));
  }
  await $`pnpm install --dir ${dir} --ignore-workspace --frozen-lockfile`;
  return resolveDep<{ version: string }>("@babel/core", join(dir, "package.json"));
}

describe("resolveDep", () => {
  test("resolves @babel/core from the 4-babel-support fixture's node_modules", async ({
    tmpDir,
  }) => {
    const babel = await resolveFixtureBabel(tmpDir, fixture4);
    expect(babel.version).toBe("7.26.0");
  });

  test("resolves @babel/core from the 179-babel-8-support fixture's node_modules", async ({
    tmpDir,
  }) => {
    const babel = await resolveFixtureBabel(tmpDir, fixture179);
    expect(babel.version).toBe("8.0.1");
  });

  test("returns different modules for the same name depending on `from`", async ({ tmpDir }) => {
    const [from7, from8] = await Promise.all([
      resolveFixtureBabel(tmpDir, fixture4),
      resolveFixtureBabel(tmpDir, fixture179),
    ]);

    expect(from7.version).toBe("7.26.0");
    expect(from8.version).toBe("8.0.1");
  });

  test("throws when the module is not installed in the target directory", async ({ tmpDir }) => {
    await writeFile(join(tmpDir, "package.json"), JSON.stringify({ name: "host" }));

    expect(() => resolveDep("nonexistent-pkg", join(tmpDir, "package.json"))).toThrow(
      /Cannot find module/,
    );
  });
});
