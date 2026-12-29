import { execFile } from "node:child_process";
import { cp, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect } from "vitest";
import { build } from "vite";
import { runBuildCommand } from "./cli/build.js";
import { run } from "./index.js";
import { test } from "./test-utils.js";

const execute = promisify(execFile);
const typescript = dirname(fileURLToPath(import.meta.resolve("typescript/package.json")));
const packageName = "example-library";

async function writeFiles(dir: string, files: Record<string, string>) {
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
}

async function project(tmpDir: string, metadata: object, files: Record<string, string>) {
  const sourceDir = join(tmpDir, "library");
  const outputDir = join(tmpDir, "dist");
  await writeFiles(sourceDir, {
    "package.json": JSON.stringify({
      name: packageName,
      version: "1.0.0",
      private: true,
      type: "module",
      ...metadata,
    }),
    ...files,
  });
  return { sourceDir, outputDir };
}

async function consumer(tmpDir: string, outputDir: string) {
  const dir = join(tmpDir, "consumer");
  await mkdir(join(dir, "node_modules"), { recursive: true });
  await cp(outputDir, join(dir, "node_modules", packageName), { recursive: true });
  return dir;
}

async function runNode(
  cwd: string,
  mode: "module" | "commonjs",
  code: string,
  flags: string[] = [],
) {
  const { stdout } = await execute(
    process.execPath,
    [...flags, `--input-type=${mode}`, "-e", code],
    { cwd },
  );
  return stdout.trim();
}

test("expands wildcard exports, preserving exact overrides, specificity, exclusions, and aliases", async ({
  tmpDir,
}) => {
  const paths = await project(
    tmpDir,
    {
      exports: {
        ".": "./main.js",
        "./features/*": "./features/*.js",
        "./features/compat/*": "./compat/*.js",
        "./features/nested/private": null,
        "./features/hidden/*": null,
        "./features/main": "./main.js",
        "./locales/*": "./locales/*.json",
      },
    },
    {
      "main.js": 'export const value = "main";',
      "features/main.js": 'export const value = "shadowed";',
      "features/nested/foo.js": 'export const value = "nested";',
      "features/nested/private.js": 'export const value = "private";',
      "features/hidden/internal.js": 'export const value = "internal";',
      "features/compat/foo.js": 'export const value = "shadowed";',
      "compat/foo.js": 'export const value = "compatible";',
      "locales/en.json": '{"hello":"Hello"}',
    },
  );
  expect(await run(paths)).toEqual({ error: false });
  const manifest = JSON.parse(await readFile(join(paths.outputDir, "package.json"), "utf8"));
  expect(manifest.exports["./features/*"]).toBeUndefined();
  expect(manifest.exports["./features/nested/private"]).toBeNull();
  expect(manifest.exports["./features/hidden/internal"]).toBeNull();
  expect(manifest.exports["./features/main"]).toEqual(manifest.exports["."]);
  expect(manifest.exports["./locales/en"]).toBe("./locales/en.json");
  expect(await readFile(join(paths.outputDir, "locales/en.json"), "utf8")).toBe(
    '{"hello":"Hello"}',
  );

  const cwd = await consumer(tmpDir, paths.outputDir);
  expect(
    await runNode(
      cwd,
      "module",
      `
    import { value as root } from 'example-library';
    import { value as alias } from 'example-library/features/main';
    import { value as nested } from 'example-library/features/nested/foo';
    import { value as compat } from 'example-library/features/compat/foo';
    console.log(root, alias, nested, compat);
  `,
    ),
  ).toBe("main main nested compatible");
  expect(
    await runNode(
      cwd,
      "commonjs",
      `
    const { value } = require('example-library/features/nested/foo');
    const { hello } = require('example-library/locales/en');
    console.log(value, hello);
  `,
    ),
  ).toBe("nested Hello");
  await expect(
    runNode(cwd, "module", "await import('example-library/features/hidden/internal')"),
  ).rejects.toThrow("ERR_PACKAGE_PATH_NOT_EXPORTED");
});

test("selects conditional wildcard exports and builds explicit import and require branches independently", async ({
  tmpDir,
}) => {
  const paths = await project(
    tmpDir,
    {
      exports: {
        ".": {
          browser: { import: "./browser.js", default: "./portable.js" },
          node: { import: "./node.js", require: "./node-require.js" },
          default: "./portable.js",
        },
        "./only-esm": { import: "./node.js", require: null },
        "./feature/*": { browser: "./web/*.js", default: "./portable/*.js" },
        "./schema": { custom: "./locales/en.json", default: "./locales/default.json" },
      },
      bin: "./cli.js",
    },
    {
      "browser.js": 'export const value = "browser";',
      "node.js": 'export const value = await Promise.resolve("node import");',
      "node-require.js": 'export const value = "node require";',
      "portable.js": 'export const value = "portable";',
      "web/one.js": 'export const value = "web";',
      "portable/one.js": 'export const value = "universal";',
      "locales/en.json": '{"value":"custom"}',
      "locales/default.json": '{"value":"default"}',
      "cli.js": 'console.log("CLI");',
    },
  );
  expect(await run(paths)).toEqual({ error: false });
  const manifest = JSON.parse(await readFile(join(paths.outputDir, "package.json"), "utf8"));
  expect(Object.keys(manifest.exports["."])).toEqual(["browser", "node", "default"]);
  expect(Object.keys(manifest.exports["."].node.import)).toEqual(["default"]);
  expect(manifest.exports["./only-esm"].require).toBeNull();
  const cwd = await consumer(tmpDir, paths.outputDir);
  const importCode = `
    import { value as root } from 'example-library';
    import { value as feature } from 'example-library/feature/one';
    console.log(root, feature);
  `;
  expect(await runNode(cwd, "module", importCode)).toBe("node import universal");
  expect(await runNode(cwd, "module", importCode, ["--conditions=browser"])).toBe("browser web");
  const requireCode =
    "console.log(require('example-library').value, require('example-library/schema').value)";
  expect(await runNode(cwd, "commonjs", requireCode)).toBe("node require default");
  expect(
    await runNode(cwd, "commonjs", requireCode, ["--conditions=browser", "--conditions=custom"]),
  ).toBe("portable custom");
  await expect(runNode(cwd, "commonjs", "require('example-library/only-esm')")).rejects.toThrow(
    "ERR_PACKAGE_PATH_NOT_EXPORTED",
  );
  const cli = await execute(process.execPath, [join(paths.outputDir, manifest.bin[packageName])]);
  expect(cli.stdout.trim()).toBe("CLI");

  await writeFiles(cwd, {
    "browser.js": `export { value } from "example-library";`,
  });
  const browser = await build({
    configFile: false,
    root: cwd,
    logLevel: "silent",
    build: { write: false, lib: { entry: "browser.js", formats: ["es"] } },
  });
  expect(browser).toEqual([
    expect.objectContaining({
      output: [expect.objectContaining({ code: expect.stringContaining('"browser"') })],
    }),
  ]);
});

async function expectTopLevelAwaitError(paths: Parameters<typeof run>[0]) {
  const result = await run(paths);
  if (!result.error) throw new Error("Expected the CommonJS build to fail");
  expect(result.errors).toHaveLength(1);
  const message = String(result.errors[0]);
  expect(message).toContain("Top-level await is not supported in CommonJS");
  expect(message).toContain('the "import" condition');
  const example = JSON.parse(message.slice(message.indexOf("\n{")));
  return { message, example };
}

test("suggests a working import-only entry for top-level await in a dual-format entry", async ({
  tmpDir,
}) => {
  const shared = 'export async function load() { return await Promise.resolve("shared"); }';
  const init = 'export const value = await Promise.resolve("initialized");';
  const paths = await project(
    tmpDir,
    { exports: "./src/main.js" },
    { "src/main.js": `${shared}\n${init}` },
  );
  const manifestPath = join(paths.sourceDir, "package.json");
  const original = await readFile(manifestPath, "utf8");
  const { message, example } = await expectTopLevelAwaitError(paths);
  expect(message).toContain("./src/main.js:2:22");
  expect(message).toContain("await Promise.resolve");
  expect(message).toContain("package.json");
  expect(await readFile(manifestPath, "utf8")).toBe(original);

  expect(example).toEqual({
    name: packageName,
    exports: { ".": "./src/main.js", "./async": { import: "./src/async.js" } },
  });
  await writeFiles(paths.sourceDir, {
    "package.json": JSON.stringify({ ...JSON.parse(original), ...example }),
    "src/main.js": shared,
    [example.exports["./async"].import]: init,
  });
  expect(await run(paths)).toEqual({ error: false });
  const cwd = await consumer(tmpDir, paths.outputDir);
  expect(
    await runNode(cwd, "commonjs", `require("example-library").load().then(console.log)`),
  ).toBe("shared");
  expect(
    await runNode(
      cwd,
      "module",
      `import { value } from "example-library/async"; console.log(value)`,
    ),
  ).toBe("initialized");
  await expect(runNode(cwd, "commonjs", `require("example-library/async")`)).rejects.toThrow(
    "ERR_PACKAGE_PATH_NOT_EXPORTED",
  );
});

test("reports transitive awaits once with the selected package's original exports and a free path", async ({
  tmpDir,
}) => {
  const exports = {
    ".": { node: { import: "./modern.js", require: "./lib/main.ts" }, default: "./shared.js" },
    "./async": "./shared.js",
    "./tools/*": "./tools/*.js",
    "./private": null,
  };
  const paths = await project(
    tmpDir,
    { exports: "./shared.js" },
    {
      "build.json": JSON.stringify({
        name: "@scope/custom",
        version: "1.0.0",
        private: true,
        exports,
        devDependencies: { typescript: "7.1.2" },
      }),
      "tsconfig.json": JSON.stringify({
        compilerOptions: { module: "NodeNext", verbatimModuleSyntax: true },
      }),
      "shared.js": "export const value = 1;",
      "tools/a.js": "export {};",
      "modern.js": "export const value = await Promise.resolve(1);",
      "lib/main.ts": 'export * from "./init.js";',
      "lib/init.ts":
        "await Promise.resolve(1);\nexport const value: number = await Promise.resolve(2);",
      "lib/async-2.ts": "export {};",
    },
  );
  const modulesDir = join(paths.sourceDir, "node_modules");
  await mkdir(modulesDir);
  await symlink(typescript, join(modulesDir, "typescript"), "junction");
  const { message, example } = await expectTopLevelAwaitError({
    ...paths,
    packagePath: "./build.json",
  });
  expect(message).toContain("./lib/init.ts:1:");
  expect(message).toContain("./lib/init.ts:2:");
  expect(message).toContain("await Promise.resolve(1)");
  expect(message).toContain("await Promise.resolve(2)");
  expect(message).not.toContain("./modern.js:");
  expect(message).toContain("build.json");
  expect(example).toEqual({
    name: "@scope/custom",
    exports: { ...exports, "./async-3": { import: "./lib/async-3.ts" } },
  });
});

test("CLI reports top-level for await in a require branch and preserves root conditions", async ({
  tmpDir,
}) => {
  const exports = { import: "./modern.js", require: "./common.js" };
  const paths = await project(
    tmpDir,
    { exports },
    {
      "modern.js": "export {};",
      "common.js": "for await (const item of []) console.log(item);",
    },
  );
  const errors: string[] = [];
  const code = await runBuildCommand(
    { ...paths, _: ["build"], $0: "smartbundle" },
    { writeError: (text) => errors.push(text) },
  );
  expect(code).toBe(1);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("./common.js:");
  expect(errors[0]).toContain(
    JSON.stringify(
      { name: packageName, exports: { ".": exports, "./async": { import: "./async.js" } } },
      null,
      2,
    ),
  );
});

test("the suggested async file stays out of CommonJS even when matched by a wildcard", async ({
  tmpDir,
}) => {
  const exports = { "./tools/*": "./src/tools/*.js" };
  const init = "export const value = await Promise.resolve(1);";
  const paths = await project(tmpDir, { exports }, { "src/tools/a.js": init });
  const { example } = await expectTopLevelAwaitError(paths);
  expect(example.exports).toEqual({
    ...exports,
    "./tools/async": { import: "./src/tools/async.js" },
  });
  await writeFiles(paths.sourceDir, {
    "package.json": JSON.stringify({ ...example, version: "1.0.0", type: "module", private: true }),
    "src/tools/a.js": "export {};",
    [example.exports["./tools/async"].import]: init,
  });
  expect(await run(paths)).toEqual({ error: false });
});

test("rewrites TypeScript and package aliases in JS and format-specific declarations", async ({
  tmpDir,
}) => {
  const paths = await project(
    tmpDir,
    {
      exports: {
        ".": {
          browser: "./src/browser.ts",
          node: { import: "./src/node.ts", require: "./src/cjs.ts" },
          default: "./src/portable.ts",
        },
        "./features/*": "./src/features/*.ts",
      },
      imports: {
        "#internal/*": "./src/internal/*.ts",
        "#names": "./src/internal/names.ts",
      },
      dependencies: { "esm-dependency": "1.0.0" },
      devDependencies: { typescript: "7.1.2" },
    },
    {
      "tsconfig.json": JSON.stringify({
        extends: "./config/base.json",
        compilerOptions: { module: "NodeNext", verbatimModuleSyntax: true },
      }),
      "config/base.json": JSON.stringify({
        compilerOptions: {
          paths: { "@internal/*": ["../src/missing/*.ts", "../src/internal/*.ts"] },
        },
      }),
      "src/node.ts": `
        export type { Options } from "#internal/options";
        export type { Name } from "@internal/names";
        export type { EsmOnly } from "esm-dependency";
      export { getName } from "#names";
      export { getOptions } from "@internal/options";
      export const mode = "esm";
      export const lazy = () => import("#internal/names");
    `,
      "src/cjs.ts": `
      export type { Options } from "#internal/options";
      export type { Name } from "@internal/names";
      export { getName } from "@internal/names";
      export { getOptions } from "#internal/options";
      export const mode = "cjs";
    `,
      "src/portable.ts": 'export const mode = "portable";',
      "src/browser.ts": 'export const mode = "browser";',
      "src/features/current.ts": 'export { getOptions } from "#internal/options";',
      "src/internal/options.ts": `
      import type { Name } from "@internal/names";
      export interface Options { name: Name }
      export const getOptions = (): Options => ({ name: "library" });
    `,
      "src/internal/names.ts":
        'export type Name = "library"; export const getName = (): Name => "library";',
      "node_modules/esm-dependency/package.json": JSON.stringify({
        name: "esm-dependency",
        version: "1.0.0",
        type: "module",
        exports: { import: "./index.mjs" },
      }),
      "node_modules/esm-dependency/index.mjs": "export {};",
      "node_modules/esm-dependency/index.d.mts": 'export type EsmOnly = "esm-only";',
    },
  );
  const modulesDir = join(paths.sourceDir, "node_modules");
  await symlink(typescript, join(modulesDir, "typescript"), "junction");
  expect(await run(paths)).toEqual({ error: false });
  const manifest = JSON.parse(await readFile(join(paths.outputDir, "package.json"), "utf8"));
  const { import: esm, require: cjs } = manifest.exports["."].node;
  for (const [branch, extension] of [
    [esm, "mjs"],
    [cjs, "js"],
  ] as const) {
    const result = await readFile(join(paths.outputDir, branch.types), "utf8");
    expect(result).toContain(`"./internal/options.${extension}"`);
    expect(result).toContain(`"./internal/names.${extension}"`);
    expect(result).not.toMatch(/#internal|@internal|#names/);
    const js = await readFile(join(paths.outputDir, branch.default), "utf8");
    expect(js).not.toMatch(/#internal|@internal|#names/);
  }

  const cwd = await consumer(tmpDir, paths.outputDir);
  await symlink(
    join(modulesDir, "esm-dependency"),
    join(cwd, "node_modules", "esm-dependency"),
    "junction",
  );
  expect(
    await runNode(
      cwd,
      "module",
      `
    import { getName, getOptions, lazy, mode } from 'example-library';
    console.log(getName(), getOptions().name, (await lazy()).getName(), mode);
  `,
    ),
  ).toBe("library library library esm");
  expect(
    await runNode(
      cwd,
      "commonjs",
      `
    const { getName, getOptions, mode } = require('example-library');
    console.log(getName(), getOptions().name, mode);
  `,
    ),
  ).toBe("library library cjs");
  await writeFiles(cwd, {
    "consumer.mts": `
      import { mode, getOptions, type Name, type Options } from 'example-library';
      import { getOptions as fromFeature } from 'example-library/features/current';
      const target: "esm" = mode;
      const options: Options = fromFeature();
      const name: Name = options.name;
    `,
    "consumer.cts": `
      import library = require('example-library');
      const target: "cjs" = library.mode;
      const options: library.Options = library.getOptions();
      const name: library.Name = options.name;
    `,
    "consumer-browser.ts": `
      import { mode } from 'example-library';
      const target: "browser" = mode;
    `,
  });
  await execute(
    process.execPath,
    [
      join(typescript, "bin", "tsc"),
      "--module",
      "NodeNext",
      "--strict",
      "--noEmit",
      "consumer.mts",
      "consumer.cts",
    ],
    { cwd },
  );
  await execute(
    process.execPath,
    [
      join(typescript, "bin", "tsc"),
      "--module",
      "ESNext",
      "--moduleResolution",
      "Bundler",
      "--customConditions",
      "browser",
      "--strict",
      "--noEmit",
      "consumer-browser.ts",
    ],
    { cwd },
  );
});

test("rejects wildcard exports that match files outside the package", async ({ tmpDir }) => {
  const paths = await project(
    tmpDir,
    {
      exports: { "./files/*": "./assets/*.txt" },
    },
    {
      "assets/local.txt": "local",
    },
  );
  await writeFile(join(tmpDir, "external.txt"), "external");
  await symlink(
    join(tmpDir, "external.txt"),
    join(paths.sourceDir, "assets", "external.txt"),
    "file",
  );
  const result = await run(paths);
  expect(result.error).toBe(true);
  if (result.error) expect(result.errors[0]).toContain("./assets/external.txt");
});

test("rejects missing wildcard branches before touching existing output", async ({ tmpDir }) => {
  const paths = await project(
    tmpDir,
    {
      exports: {
        "./features/*": { browser: "./web/*.js", default: "./portable/*.js" },
      },
    },
    {
      "web/one.js": 'export const value = "one";',
      "portable/two.js": 'export const value = "two";',
    },
  );
  await writeFiles(paths.outputDir, { "previous.txt": "previous build" });
  const result = await run(paths);
  expect(result.error).toBe(true);
  if (result.error) expect(result.errors[0]).toContain("./portable/one.js");
  expect(await readFile(join(paths.outputDir, "previous.txt"), "utf8")).toBe("previous build");
});
