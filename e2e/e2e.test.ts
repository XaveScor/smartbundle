import * as path from "node:path";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { describe, test, expect, beforeAll, afterAll, onTestFinished } from "vitest";
import { $ } from "zx";
import { run } from "../src/index.js";

function buildBaseImage(path: string) {
  const dockerOutput = $.sync`docker build -q ${path} | sed 's/^.*://'`.text();
  return dockerOutput.trim();
}

// We need to copy the files only if they don't exist in the destination directory
async function prepareTestDir(fixture: string) {
  const testDirPath = await fs.mkdtemp(path.join(tmpdir(), `smartbundle-${fixture}-`));
  onTestFinished(() => fs.rm(testDirPath, { recursive: true, force: true }));
  await fs.cp(path.resolve(import.meta.dirname, fixture), testDirPath, {
    recursive: true,
    filter: (source) => path.basename(source) !== "node_modules",
  });
  await fs.cp(path.resolve(import.meta.dirname, "common"), testDirPath, {
    recursive: true,
    force: false,
  });
  return testDirPath;
}

describe("e2e", () => {
  let testLibDir = "";
  beforeAll(async () => {
    testLibDir = await fs.mkdtemp(path.join(tmpdir(), "smartbundle-test-lib"));
    const result = await run({
      sourceDir: path.resolve(import.meta.dirname, "test-lib"),
      outputDir: testLibDir,
    });
    expect(
      result.error,
      result.error ? String(result.errors[0]) : undefined,
    ).toBe(false);
  });
  afterAll(async () => {
    if (testLibDir) await fs.rm(testLibDir, { recursive: true, force: true });
  });

  test("bun", async () => {
    const testDirPath = await prepareTestDir("bun");
    const dockerHash = buildBaseImage(testDirPath);

    expect($.sync`docker run -v ${testLibDir}:/test-lib ${dockerHash}`.text())
      .toMatchInlineSnapshot(`
      "cjs root default import: root/default
      cjs root named import: root/named
      cjs subroute default import: subroute/default
      cjs subroute named import: subroute/named
      cjs renamed default import: root/renamed
      cjs renamed named import: root/renamed
      cjs only default import: onlyDefault/default
      cjs only named import: onlyNamed/named
      onlySideEffect
      onlySideEffect
      esm root default import: root/default
      esm root named import: root/named
      esm root dynamic default import: root/default
      esm root dynamic named import: root/named
      esm subroute default import: subroute/default
      esm subroute named import: subroute/named
      esm subroute dynamic default import: subroute/default
      esm subroute dynamic named import: subroute/named
      esm renamed default import: root/renamed
      esm renamed named import: root/renamed
      esm renamed dynamic default import: root/renamed
      esm renamed dynamic named import: root/renamed
      esm only default import: onlyDefault/default
      esm only dynamic default import: onlyDefault/default
      esm only named import: onlyNamed/named
      esm only dynamic named import: onlyNamed/named
      esm only side effect import
      esm only dynamic side effect import
      "
    `);
  });

  describe("node", () => {
    test("v18", async () => {
      const testDirPath = await prepareTestDir("node18");
      const dockerHash = buildBaseImage(testDirPath);

      expect($.sync`docker run -v ${testLibDir}:/test-lib ${dockerHash}`.text())
        .toMatchInlineSnapshot(`
        "cjs root default import: root/default
        cjs root named import: root/named
        cjs subroute default import: subroute/default
        cjs subroute named import: subroute/named
        cjs renamed default import: root/renamed
        cjs renamed named import: root/renamed
        cjs only default import: onlyDefault/default
        cjs only named import: onlyNamed/named
        onlySideEffect
        onlySideEffect
        esm root default import: root/default
        esm root named import: root/named
        esm root dynamic default import: root/default
        esm root dynamic named import: root/named
        esm subroute default import: subroute/default
        esm subroute named import: subroute/named
        esm subroute dynamic default import: subroute/default
        esm subroute dynamic named import: subroute/named
        esm renamed default import: root/renamed
        esm renamed named import: root/renamed
        esm renamed dynamic default import: root/renamed
        esm renamed dynamic named import: root/renamed
        esm only default import: onlyDefault/default
        esm only dynamic default import: onlyDefault/default
        esm only named import: onlyNamed/named
        esm only dynamic named import: onlyNamed/named
        esm only side effect import
        esm only dynamic side effect import
        "
      `);
    });

    test("v20", async () => {
      const testDirPath = await prepareTestDir("node20");
      const dockerHash = buildBaseImage(testDirPath);

      expect($.sync`docker run -v ${testLibDir}:/test-lib ${dockerHash}`.text())
        .toMatchInlineSnapshot(`
        "cjs root default import: root/default
        cjs root named import: root/named
        cjs subroute default import: subroute/default
        cjs subroute named import: subroute/named
        cjs renamed default import: root/renamed
        cjs renamed named import: root/renamed
        cjs only default import: onlyDefault/default
        cjs only named import: onlyNamed/named
        onlySideEffect
        onlySideEffect
        esm root default import: root/default
        esm root named import: root/named
        esm root dynamic default import: root/default
        esm root dynamic named import: root/named
        esm subroute default import: subroute/default
        esm subroute named import: subroute/named
        esm subroute dynamic default import: subroute/default
        esm subroute dynamic named import: subroute/named
        esm renamed default import: root/renamed
        esm renamed named import: root/renamed
        esm renamed dynamic default import: root/renamed
        esm renamed dynamic named import: root/renamed
        esm only default import: onlyDefault/default
        esm only dynamic default import: onlyDefault/default
        esm only named import: onlyNamed/named
        esm only dynamic named import: onlyNamed/named
        esm only side effect import
        esm only dynamic side effect import
        "
      `);
    });

    test("v22", async () => {
      const testDirPath = await prepareTestDir("node22");
      const dockerHash = buildBaseImage(testDirPath);

      expect($.sync`docker run -v ${testLibDir}:/test-lib ${dockerHash}`.text())
        .toMatchInlineSnapshot(`
        "cjs root default import: root/default
        cjs root named import: root/named
        cjs subroute default import: subroute/default
        cjs subroute named import: subroute/named
        cjs renamed default import: root/renamed
        cjs renamed named import: root/renamed
        cjs only default import: onlyDefault/default
        cjs only named import: onlyNamed/named
        onlySideEffect
        onlySideEffect
        esm root default import: root/default
        esm root named import: root/named
        esm root dynamic default import: root/default
        esm root dynamic named import: root/named
        esm subroute default import: subroute/default
        esm subroute named import: subroute/named
        esm subroute dynamic default import: subroute/default
        esm subroute dynamic named import: subroute/named
        esm renamed default import: root/renamed
        esm renamed named import: root/renamed
        esm renamed dynamic default import: root/renamed
        esm renamed dynamic named import: root/renamed
        esm only default import: onlyDefault/default
        esm only dynamic default import: onlyDefault/default
        esm only named import: onlyNamed/named
        esm only dynamic named import: onlyNamed/named
        esm only side effect import
        esm only dynamic side effect import
        "
      `);
    });

    test("v24", async () => {
      const testDirPath = await prepareTestDir("node24");
      const dockerHash = buildBaseImage(testDirPath);

      expect($.sync`docker run -v ${testLibDir}:/test-lib ${dockerHash}`.text())
        .toMatchInlineSnapshot(`
          "cjs root default import: root/default
          cjs root named import: root/named
          cjs subroute default import: subroute/default
          cjs subroute named import: subroute/named
          cjs renamed default import: root/renamed
          cjs renamed named import: root/renamed
          cjs only default import: onlyDefault/default
          cjs only named import: onlyNamed/named
          onlySideEffect
          onlySideEffect
          esm root default import: root/default
          esm root named import: root/named
          esm root dynamic default import: root/default
          esm root dynamic named import: root/named
          esm subroute default import: subroute/default
          esm subroute named import: subroute/named
          esm subroute dynamic default import: subroute/default
          esm subroute dynamic named import: subroute/named
          esm renamed default import: root/renamed
          esm renamed named import: root/renamed
          esm renamed dynamic default import: root/renamed
          esm renamed dynamic named import: root/renamed
          esm only default import: onlyDefault/default
          esm only dynamic default import: onlyDefault/default
          esm only named import: onlyNamed/named
          esm only dynamic named import: onlyNamed/named
          esm only side effect import
          esm only dynamic side effect import
          "
        `);
    });
  });

  describe("webpack", () => {
    test("v4", async () => {
      const testDirPath = await prepareTestDir("webpack4");
      const dockerHash = buildBaseImage(testDirPath);

      expect($.sync`docker run -v ${testLibDir}:/test-lib ${dockerHash}`.text())
        .toMatchInlineSnapshot(`
          "
          > cjs@1.0.0 build
          > webpack

             12 modules
          cjs root default import: root/default
          cjs root named import: root/named
          cjs subroute default import: subroute/default
          cjs subroute named import: subroute/named
          cjs renamed default import: root/renamed
          cjs renamed named import: root/renamed
          cjs only default import: onlyDefault/default
          cjs only named import: onlyNamed/named
          onlySideEffect

          > esm@1.0.0 build
          > webpack

             6 modules
          esm root default import: root/default
          esm root named import: root/named
          esm subroute default import: subroute/default
          esm subroute named import: subroute/named
          esm renamed default import: root/renamed
          esm renamed named import: root/renamed
          esm root dynamic default import: root/default
          esm root dynamic named import: root/named
          esm subroute dynamic default import: subroute/default
          esm subroute dynamic named import: subroute/named
          esm renamed dynamic default import: root/renamed
          esm renamed dynamic named import: root/renamed
          "
        `);
    });

    test("v5", async () => {
      const testDirPath = await prepareTestDir("webpack5");
      const dockerHash = buildBaseImage(testDirPath);

      expect($.sync`docker run -v ${testLibDir}:/test-lib ${dockerHash}`.text())
        .toMatchInlineSnapshot(`
          "
          > cjs@1.0.0 build
          > webpack

          cjs root default import: root/default
          cjs root named import: root/named
          cjs subroute default import: subroute/default
          cjs subroute named import: subroute/named
          cjs renamed default import: root/renamed
          cjs renamed named import: root/renamed
          cjs only default import: onlyDefault/default
          cjs only named import: onlyNamed/named
          onlySideEffect

          > esm@1.0.0 build
          > webpack

          onlySideEffect
          esm root default import: root/default
          esm root named import: root/named
          esm root dynamic default import: root/default
          esm root dynamic named import: root/named
          esm subroute default import: subroute/default
          esm subroute named import: subroute/named
          esm subroute dynamic default import: subroute/default
          esm subroute dynamic named import: subroute/named
          esm renamed default import: root/renamed
          esm renamed named import: root/renamed
          esm renamed dynamic default import: root/renamed
          esm renamed dynamic named import: root/renamed
          esm only default import: onlyDefault/default
          esm only dynamic default import: onlyDefault/default
          esm only named import: onlyNamed/named
          esm only dynamic named import: onlyNamed/named
          esm only side effect import
          esm only dynamic side effect import
          "
        `);
    });
  });

  test("rspack", async () => {
    const testDirPath = await prepareTestDir("rspack");
    const dockerHash = buildBaseImage(testDirPath);

    expect($.sync`docker run  -v ${testLibDir}:/test-lib ${dockerHash}`.text())
      .toMatchInlineSnapshot(`
        "
        > cjs@1.0.0 build
        > rspack build

        cjs root default import: root/default
        cjs root named import: root/named
        cjs subroute default import: subroute/default
        cjs subroute named import: subroute/named
        cjs renamed default import: root/renamed
        cjs renamed named import: root/renamed
        cjs only default import: onlyDefault/default
        cjs only named import: onlyNamed/named
        onlySideEffect

        > esm@1.0.0 build
        > rspack build

        onlySideEffect
        esm root default import: root/default
        esm root named import: root/named
        esm root dynamic default import: root/default
        esm root dynamic named import: root/named
        esm subroute default import: subroute/default
        esm subroute named import: subroute/named
        esm subroute dynamic default import: subroute/default
        esm subroute dynamic named import: subroute/named
        esm renamed default import: root/renamed
        esm renamed named import: root/renamed
        esm renamed dynamic default import: root/renamed
        esm renamed dynamic named import: root/renamed
        esm only default import: onlyDefault/default
        esm only dynamic default import: onlyDefault/default
        esm only named import: onlyNamed/named
        esm only dynamic named import: onlyNamed/named
        esm only side effect import
        esm only dynamic side effect import
        "
      `);
  });

  describe("metro", () => {
    test("v0.81", async () => {
      const testDirPath = await prepareTestDir("metro0_81");
      const dockerHash = buildBaseImage(testDirPath);

      expect(
        $.sync`docker run  -v ${testLibDir}:/test-lib ${dockerHash}`.text(),
      ).toMatchInlineSnapshot(`
        "
        > cjs@1.0.0 build
        > metro build ./test.js --out ./test.bundle.js --platform node

         BUNDLE  ./test.js 

        cjs root default import: root/default
        cjs root named import: root/named
        cjs subroute default import: subroute/default
        cjs subroute named import: subroute/named
        cjs renamed default import: root/renamed
        cjs renamed named import: root/renamed
        cjs only default import: onlyDefault/default
        cjs only named import: onlyNamed/named
        onlySideEffect
        "
      `);
    });
  });

  describe("TypeScript 7.1.2 output", () => {
    const allModuleResolutions = [
      "node10",
      "bundler",
      "node16cjs",
      "node16es",
    ] as const;
    const typescriptVersions = ["5.0.4", "5.9.3", "6.0.3", "7.0.2", "7.1.2"] as const;

    for (const consumerVersion of typescriptVersions) {
      const moduleResolutions = consumerVersion.startsWith("7.")
        ? allModuleResolutions.filter((resolution) => resolution !== "node10")
        : allModuleResolutions;

      describe(`consumed with TypeScript ${consumerVersion}`, () => {
        let consumerDirPath = "";

        beforeAll(async () => {
          consumerDirPath = await fs.mkdtemp(path.join(tmpdir(), `smartbundle-ts-${consumerVersion}-`));
          await fs.writeFile(
            path.join(consumerDirPath, "package.json"),
            JSON.stringify({
              private: true,
              dependencies: { "test-lib": `file:${testLibDir}` },
              devDependencies: { typescript: consumerVersion },
            }),
          );

          for (const moduleResolution of moduleResolutions) {
            const fixtureDirPath = path.resolve(import.meta.dirname, "typescript", moduleResolution);
            const resolutionDirPath = path.join(consumerDirPath, moduleResolution);
            await fs.mkdir(resolutionDirPath);
            await Promise.all([
              fs.copyFile(path.join(fixtureDirPath, "index.ts"), path.join(resolutionDirPath, "index.ts")),
              fs.copyFile(
                path.join(fixtureDirPath, "tsconfig.json"),
                path.join(resolutionDirPath, "tsconfig.json"),
              ),
            ]);

            if (moduleResolution.startsWith("node16")) {
              await fs.writeFile(
                path.join(resolutionDirPath, "package.json"),
                JSON.stringify({ type: moduleResolution === "node16es" ? "module" : "commonjs" }),
              );
            }
          }

          $.sync`pnpm --dir ${consumerDirPath} install --silent --ignore-workspace --lockfile=false`;
        }, 60_000);

        afterAll(async () => {
          if (consumerDirPath) await fs.rm(consumerDirPath, { recursive: true, force: true });
        });

        test.each(moduleResolutions)("moduleResolution: %s", (moduleResolution) => {
          const tsconfigPath = path.join(consumerDirPath, moduleResolution, "tsconfig.json");
          const extraArgs =
            consumerVersion.startsWith("6.") && moduleResolution === "node10"
              ? ["--ignoreDeprecations", "6.0"]
              : [];

          expect(
            $.sync`pnpm --dir ${consumerDirPath} --silent exec tsc --project ${tsconfigPath} ${extraArgs}`.text(),
          ).toBe("");
        });
      });
    }
  });
});
