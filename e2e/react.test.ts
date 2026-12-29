import * as fs from "node:fs/promises";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { execFile, type ExecFileOptions } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { run } from "../src/index.js";

const execAsync = promisify(execFile);

async function execute(
  command: string,
  args: string[],
  options: ExecFileOptions = {},
) {
  try {
    return await execAsync(command, args, { ...options, encoding: "utf8" });
  } catch (error) {
    const failure = error as Error & { stdout?: string; stderr?: string };
    throw new Error(
      [
        failure.message,
        failure.stdout,
        failure.stderr && !failure.message.includes(failure.stderr)
          ? failure.stderr
          : undefined,
      ].filter(Boolean).join("\n"),
      { cause: error },
    );
  }
}

const fixtures = path.join(import.meta.dirname, "react");
// Latest stable patches verified against the npm registry. One pin per major,
// including the same TypeScript pins used by e2e/e2e.test.ts.
const reactVersions = [
  { react: "16.14.0", types: "16.14.70", jsx: "react" },
  { react: "17.0.2", types: "17.0.93", jsx: "react-jsx" },
  { react: "18.3.1", types: "18.3.31", jsx: "react-jsx" },
  { react: "19.3.0", types: "19.3.0", jsx: "react-jsx" },
] as const;
const typescriptVersions = ["5.9.3", "6.0.3", "7.0.2", "7.1.2"] as const;
const buildTypescript = "7.1.2";
const packageName = "smartbundle-react-matrix";

type PackageExports = Record<
  "." | "./jsx",
  {
    import: { types?: string; default: string };
    require: { types?: string; default: string };
  }
>;

async function writeJson(file: string, value: unknown) {
  await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n");
}

async function install(directory: string) {
  await execute(
    "pnpm",
    [
      "--dir",
      directory,
      "install",
      "--silent",
      "--ignore-workspace",
      "--lockfile=false",
    ],
    { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
  );
}

async function expectInstalled(
  directory: string,
  versions: Record<string, string>,
) {
  for (const [name, version] of Object.entries(versions)) {
    const manifest = JSON.parse(
      await fs.readFile(
        path.join(directory, "node_modules", name, "package.json"),
        "utf8",
      ),
    );
    expect(manifest.version, `${directory}: ${name}`).toBe(version);
  }
}

async function prepareConsumer(
  directory: string,
  output: string,
  version: (typeof reactVersions)[number],
  typescript: string,
) {
  const consumer = path.join(directory, `consumer-${typescript}`);
  await fs.mkdir(consumer);
  await writeJson(path.join(consumer, "package.json"), {
    private: true,
    dependencies: {
      [packageName]: `file:${output}`,
      react: version.react,
      "react-dom": version.react,
    },
    devDependencies: { typescript, "@types/react": version.types },
  });
  for (const format of ["esm", "cjs", "bundler"] as const) {
    const target = path.join(consumer, format);
    await fs.mkdir(target);
    await writeJson(path.join(target, "package.json"), {
      type: format === "cjs" ? "commonjs" : "module",
    });
    await fs.copyFile(
      path.join(fixtures, "consumer.tsx"),
      path.join(target, "index.tsx"),
    );
    await writeJson(path.join(target, "tsconfig.json"), {
      compilerOptions: {
        target: "ES2020",
        module: format === "bundler" ? "ESNext" : "NodeNext",
        moduleResolution: format === "bundler" ? "Bundler" : "NodeNext",
        jsx: version.jsx,
        strict: true,
        skipLibCheck: false,
        noEmit: true,
        types: ["react"],
      },
      include: ["index.tsx"],
    });
  }
  await install(consumer);
  await expectInstalled(consumer, {
    typescript,
    react: version.react,
    "react-dom": version.react,
    "@types/react": version.types,
  });
  if (typescript === buildTypescript) {
    for (const file of ["assert-runtime.cjs", "runtime.mjs", "runtime.cjs"]) {
      await fs.copyFile(path.join(fixtures, file), path.join(consumer, file));
    }
  }
  return consumer;
}

describe("React integration matrix (local, isolated pnpm installs)", () => {
  for (const version of reactVersions) {
    describe(`React ${version.react}: ${version.jsx === "react" ? "classic" : "automatic"} JSX`, () => {
      let directory = "";
      let output = "";
      let exports: PackageExports;
      let runtimeConsumer = "";

      beforeAll(async () => {
        directory = await fs.realpath(
          await fs.mkdtemp(path.join(tmpdir(), `smartbundle-react-${version.react}-`)),
        );
        const source = path.join(directory, "source");
        output = path.join(directory, "package");
        await fs.mkdir(source);
        await writeJson(path.join(source, "package.json"), {
          name: packageName,
          version: "1.0.0",
          private: true,
          type: "module",
          exports: { ".": "./index.tsx", "./jsx": "./plain.jsx" },
          peerDependencies: { react: version.react, "@types/react": version.types },
          devDependencies: {
            react: version.react,
            "@types/react": version.types,
            typescript: buildTypescript,
          },
        });
        await writeJson(path.join(source, "tsconfig.json"), {
          compilerOptions: {
            target: "ES2020",
            module: "NodeNext",
            moduleResolution: "NodeNext",
            jsx: version.jsx,
            strict: true,
            noEmitOnError: true,
            verbatimModuleSyntax: true,
          },
          include: ["index.tsx"],
        });
        // Classic JSX needs a React binding; automatic fixtures deliberately
        // have no React namespace/global binding in either JSX or TSX.
        for (const file of ["index.tsx", "plain.jsx"]) {
          const content = await fs.readFile(path.join(fixtures, file), "utf8");
          await fs.writeFile(
            path.join(source, file),
            (version.jsx === "react" ? 'import * as React from "react";\n' : "") +
              content,
          );
        }
        await install(source);
        await expectInstalled(source, {
          react: version.react,
          "@types/react": version.types,
          typescript: buildTypescript,
        });
        const result = await run({ sourceDir: source, outputDir: output });
        expect(
          result.error,
          result.error ? result.errors.map(String).join("\n") : undefined,
        ).toBe(false);
        const manifest = JSON.parse(
          await fs.readFile(path.join(output, "package.json"), "utf8"),
        );
        exports = manifest.exports;
        expect(manifest.peerDependencies).toEqual({
          react: version.react,
          "@types/react": version.types,
        });
        runtimeConsumer = await prepareConsumer(
          directory,
          output,
          version,
          buildTypescript,
        );
      }, 180_000);

      afterAll(async () => {
        if (directory) await fs.rm(directory, { recursive: true, force: true });
      });

      test.each(["import", "require"] as const)("%s output keeps React external and selects the JSX runtime", async (format) => {
        for (const entry of [".", "./jsx"] as const) {
          const target = exports[entry][format].default;
          expect(target).toMatch(format === "import" ? /\.mjs$/ : /\.js$/);
          const code = await fs.readFile(path.join(output, target), "utf8");
          if (version.jsx === "react") {
            expect(code).toMatch(/(?:from\s*|require\(\s*)["']react["']/);
            expect(code).toContain("createElement");
            expect(code).not.toContain("react/jsx-runtime");
          } else {
            expect(code).toMatch(/(?:from\s*|require\(\s*)["']react\/jsx-runtime["']/);
            expect(code).not.toContain("createElement");
          }
          expect(code).not.toContain("jsx-dev-runtime");
        }
        const declaration = exports["."][format].types;
        expect(declaration).toMatch(format === "import" ? /\.d\.mts$/ : /\.d\.ts$/);
        expect(
          await fs.readFile(path.join(output, declaration!), "utf8"),
        ).toContain("GreetingProps");

        const files = await fs.readdir(output, { recursive: true });
        expect(files.some((file) => /(?:node_modules|\.pnpm)/.test(file))).toBe(false);
        const maps = files.filter((file) =>
          file.endsWith(format === "import" ? ".mjs.map" : ".js.map"),
        );
        expect(maps.length).toBeGreaterThanOrEqual(2);
        for (const file of maps) {
          const map = JSON.parse(await fs.readFile(path.join(output, file), "utf8"));
          expect(
            map.sources.some((source: string) => /node_modules|\.pnpm/.test(source)),
            file,
          ).toBe(false);
        }
      });

      for (const typescript of typescriptVersions) {
        describe(`declarations consumed with TypeScript ${typescript}`, () => {
          let consumer = "";

          beforeAll(async () => {
            consumer =
              typescript === buildTypescript
                ? runtimeConsumer
                : await prepareConsumer(directory, output, version, typescript);
          }, 180_000);

          test.each(["esm", "cjs", "bundler"] as const)("%s: checks React props, children and refs through emitted declarations", async (format) => {
            const { stdout } = await execute(
              process.execPath,
              [
                path.join(consumer, "node_modules/typescript/bin/tsc"),
                "--project",
                path.join(consumer, format, "tsconfig.json"),
                "--listFiles",
              ],
              { cwd: consumer, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
            );
            // Verify the compiler actually loaded the format-specific emitted
            // declaration, rather than a source fixture or an any-typed stub.
            const declaration =
              exports["."][format === "cjs" ? "require" : "import"].types!;
            expect(
              stdout.split(/\r?\n/).some((file) =>
                file.endsWith(declaration.slice(1)),
              ),
            ).toBe(true);
          }, 60_000);
        });
      }

      const renderingExtensions = version.react === "17.0.2"
        ? ["cjs"] as const
        : ["mjs", "cjs"] as const;

      if (version.react === "17.0.2") {
        // Known limitation: React 17 has no exports map, so native Node ESM
        // cannot resolve the emitted extensionless react/jsx-runtime import.
        test("known limitation: React 17 native ESM cannot resolve react/jsx-runtime", async () => {
          const failure = await execute(
            process.execPath,
            [path.join(runtimeConsumer, "runtime.mjs"), version.react],
            {
              cwd: runtimeConsumer,
              env: { ...process.env, NODE_ENV: "production" },
              timeout: 30_000,
            },
          ).then(
            () => undefined,
            (error: Error) => error,
          );
          expect(failure).toBeInstanceOf(Error);
          expect(failure?.cause).toMatchObject({
            code: 1,
            killed: false,
            stdout: "",
            stderr: expect.stringMatching(
              /Error \[ERR_MODULE_NOT_FOUND\]: Cannot find module ['"][^'"\r\n]+\/react\/jsx-runtime['"] imported from/,
            ),
          });
          expect(failure?.cause).toMatchObject({
            stderr: expect.stringMatching(/\bcode: ['"]ERR_MODULE_NOT_FOUND['"]/),
          });
        }, 30_000);
      }

      test.each(renderingExtensions)("%s: renders the installed package with the matching React runtime", async (extension) => {
        const { stdout, stderr } = await execute(
          process.execPath,
          [path.join(runtimeConsumer, `runtime.${extension}`), version.react],
          {
            cwd: runtimeConsumer,
            env: { ...process.env, NODE_ENV: "production" },
            timeout: 30_000,
          },
        );
        expect(stderr).toBe("");
        expect(stdout).toBe(`React ${version.react}: rendered TSX and JSX\n`);
      }, 30_000);
    });
  }
});
