import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { run } from "../../src/index.js";

const exec = promisify(execFile);
const fixtures = join(import.meta.dirname, "fixtures");
const timeout = 300_000;
const expectedCjs = {
  root: ["root/default", "root/named"],
  subpath: ["subpath/default", "subpath/named"],
  onlyDefault: "only/default",
  onlyNamed: "only/named",
  sideEffect: true,
  lazyEffect: true,
};
const expectedEsm = {
  ...expectedCjs,
  dynamic: {
    root: expectedCjs.root,
    subpath: expectedCjs.subpath,
    onlyDefault: expectedCjs.onlyDefault,
    onlyNamed: expectedCjs.onlyNamed,
  },
};
const expectedBrowser = { esm: expectedEsm, cjs: expectedEsm };

async function execute(cwd: string, command: string, args: string[]) {
  try {
    return await exec(command, args, {
      cwd,
      timeout,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    });
  } catch (error) {
    const result = error as Error & { stdout?: string; stderr?: string };
    throw new Error(
      `${command} ${args.join(" ")} in ${cwd}\n${result.message}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`,
    );
  }
}

async function pnpm(cwd: string, ...args: string[]) {
  return execute(cwd, "pnpm", args);
}

function consumerResult(stdout: string) {
  const line = stdout.split(/\r?\n/).find((line) => line.startsWith("CONSUMER_RESULT:"));
  expect(line, stdout).toBeDefined();
  return JSON.parse(line!.slice("CONSUMER_RESULT:".length));
}

async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Missing server port");
  }
  return address.port;
}

async function closeServer(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function stopChild(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => child.kill("SIGKILL"), 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

// Serve the actual production browser assets, including dynamic-import chunks.
async function withStaticServer(directory: string, check: (url: string) => Promise<void>) {
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url!, "http://localhost").pathname);
      const file = resolve(directory, `.${pathname === "/" ? "/index.html" : pathname}`);
      if (!file.startsWith(resolve(directory) + sep)) {
        throw new Error("Invalid asset path");
      }
      const contents = await readFile(file);
      const type = file.endsWith(".html")
        ? "text/html"
        : file.endsWith(".js")
          ? "text/javascript"
          : "application/octet-stream";
      response.writeHead(200, { "Content-Type": type });
      response.end(contents);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  try {
    const port = await listen(server);
    await check(`http://127.0.0.1:${port}`);
  } finally {
    await closeServer(server);
  }
}

async function withNextServer(directory: string, check: (url: string) => Promise<void>) {
  const reservation = createServer();
  const port = await listen(reservation);
  await closeServer(reservation);
  // Execute the installed CLI directly so termination also stops the server.
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: directory,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.on("data", (chunk) => {
    output += chunk;
  });
  child.on("error", (error) => {
    output += error.message;
  });
  const url = `http://127.0.0.1:${port}`;
  try {
    const deadline = Date.now() + 60_000;
    while (true) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(output);
      }
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
        await response.body?.cancel();
        if (response.ok) break;
      } catch {
        // Wait for the production server to bind.
      }
      if (Date.now() > deadline) {
        throw new Error(`Next startup timed out\n${output}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await check(url);
  } catch (error) {
    throw new Error(`${String(error)}\n${output}`);
  } finally {
    await stopChild(child);
  }
}

describe("generated package consumer bundlers (no Docker)", () => {
  let suiteDir = "";
  let libraryDir = "";

  beforeAll(async () => {
    suiteDir = await mkdtemp(join(tmpdir(), "smartbundle-consumer-bundlers-"));
    libraryDir = join(suiteDir, "library");
    const result = await run({
      sourceDir: join(fixtures, "library"),
      outputDir: libraryDir,
    });
    expect(result.error, result.error ? String(result.errors[0]) : undefined).toBe(false);
    const manifest = JSON.parse(await readFile(join(libraryDir, "package.json"), "utf8"));
    for (const subpath of [
      ".",
      "./subpath",
      "./default-only",
      "./named-only",
      "./effect",
      "./dynamic-effect",
    ]) {
      expect(manifest.exports[subpath].import.default).toMatch(/\.mjs$/);
      expect(manifest.exports[subpath].require.default).toMatch(/\.js$/);
    }
  }, timeout);

  afterAll(async () => {
    if (suiteDir) await rm(suiteDir, { recursive: true, force: true });
  });

  async function withConsumer(name: string, check: (directory: string) => Promise<void>) {
    const directory = join(suiteDir, name);
    try {
      await cp(join(fixtures, "common"), directory, { recursive: true });
      await cp(join(fixtures, name), directory, { recursive: true });
      const manifestPath = join(directory, "package.json");
      const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
      manifest.dependencies = { "smartbundle-consumer-lib": `file:${libraryDir}` };
      await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
      // pnpm needs the fixture workspace to apply its dependency overrides.
      const workspaceArgs = existsSync(join(directory, "pnpm-workspace.yaml"))
        ? []
        : ["--ignore-workspace"];
      // These consumers ship prebuilt native binaries as optional dependencies.
      await pnpm(
        directory,
        "install",
        ...workspaceArgs,
        "--lockfile=false",
        "--ignore-scripts",
      );
      await check(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  async function checkNode(directory: string, esm: string, cjs: string) {
    expect(consumerResult((await execute(directory, process.execPath, [esm])).stdout)).toEqual(
      expectedEsm,
    );
    expect(consumerResult((await execute(directory, process.execPath, [cjs])).stdout)).toEqual(
      expectedEsm,
    );
  }

  async function checkBrowser(directory: string, url: string, next = false) {
    // Playwright is pinned in each browser consumer; no fixture-local test runner.
    await pnpm(directory, "exec", "playwright", "install", "chromium");
    const result = await execute(directory, process.execPath, [
      "browser-check.mjs",
      url,
      ...(next ? ["next"] : []),
    ]);
    expect(consumerResult(result.stdout)).toEqual(expectedBrowser);
  }

  async function expectInstalledVersion(directory: string, name: string, version: string) {
    const manifest = JSON.parse(
      await readFile(join(directory, "node_modules", name, "package.json"), "utf8"),
    );
    expect(manifest.version, `Installed ${name} version`).toBe(version);
  }

  test(
    "Vite 8.3.4 production browser ESM and CJS",
    async () => {
      await withConsumer("vite8", async (directory) => {
        await pnpm(directory, "exec", "vite", "build");
        await withStaticServer(join(directory, "dist"), (url) => checkBrowser(directory, url));
      });
    },
    timeout,
  );

  test(
    "Rollup 4.64.6 ESM and CJS with CommonJS plugin",
    async () => {
      await withConsumer("rollup4", async (directory) => {
        await pnpm(directory, "exec", "rollup", "--config");
        await checkNode(directory, "dist/esm.cjs", "dist/cjs.cjs");
      });
    },
    timeout,
  );

  const parcel2Version = "2.16.4";
  test(
    `Parcel ${parcel2Version} production browser ESM and CJS`,
    async () => {
      await withConsumer("parcel2", async (directory) => {
        await expectInstalledVersion(directory, "parcel", parcel2Version);
        await pnpm(directory, "exec", "parcel", "build", "index.html", "--no-cache");
        await withStaticServer(join(directory, "dist"), (url) => checkBrowser(directory, url));
      });
    },
    timeout,
  );

  test(
    "Browserify 17.0.1 CommonJS only (main and physical subpath fallback)",
    async () => {
      await withConsumer("browserify17", async (directory) => {
        // Browserify does not implement conditional exports or native ESM imports.
        await pnpm(directory, "exec", "browserify", "runner-cjs.cjs", "--outfile", "bundle.cjs");
        expect(
          consumerResult((await execute(directory, process.execPath, ["bundle.cjs"])).stdout),
        ).toEqual(expectedCjs);
      });
    },
    timeout,
  );

  test(
    "esbuild 0.28.2 ESM and CJS",
    async () => {
      await withConsumer("esbuild0", async (directory) => {
        await pnpm(
          directory,
          "exec",
          "esbuild",
          "runner-esm.js",
          "--bundle",
          "--platform=node",
          "--format=esm",
          "--splitting",
          "--outdir=dist",
          "--out-extension:.js=.mjs",
        );
        await pnpm(
          directory,
          "exec",
          "esbuild",
          "runner-cjs-dynamic.cjs",
          "--bundle",
          "--platform=node",
          "--format=cjs",
          "--outfile=dist/cjs.cjs",
        );
        await checkNode(directory, "dist/runner-esm.mjs", "dist/cjs.cjs");
      });
    },
    timeout,
  );

  test(
    "Rspack 2.2.9 ESM and CJS",
    async () => {
      await withConsumer("rspack2", async (directory) => {
        await pnpm(directory, "exec", "rspack", "build");
        await checkNode(directory, "dist/esm.cjs", "dist/cjs.cjs");
      });
    },
    timeout,
  );

  const next16Version = "16.5.3";
  test(
    `Next.js ${next16Version} production Turbopack server and hydrated client ESM and CJS`,
    async () => {
      await withConsumer("next16", async (directory) => {
        await expectInstalledVersion(directory, "next", next16Version);
        await pnpm(directory, "exec", "next", "build", "--turbopack");
        await withNextServer(directory, async (url) => {
          const response = await fetch(url);
          expect(response.status).toBe(200);
          const html = await response.text();
          const serverResult = html.match(/<pre id="server-result">([^<]+)<\/pre>/);
          expect(serverResult, html).not.toBeNull();
          const json = serverResult![1].replaceAll("&quot;", '"').replaceAll("&amp;", "&");
          expect(JSON.parse(json)).toEqual(expectedBrowser);
          await checkBrowser(directory, url, true);
        });
      });
    },
    timeout,
  );
});
