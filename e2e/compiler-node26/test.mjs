import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

assert.equal(process.versions.node, "26.11.1");
const require = createRequire(import.meta.url);
const sourceRequire = createRequire("/app/source/package.json");
const compilerManifestPath = sourceRequire.resolve("typescript/package.json");
const compilerManifest = sourceRequire(compilerManifestPath);
assert.equal(compilerManifest.version, "7.1.2");

function execute(script, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: "/app/source",
    encoding: "utf8",
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

const smartbundle = require("./smartbundle/package.json");
const bin = resolve("/app/smartbundle", smartbundle.bin.smartbundle);
execute(bin, "--help");
execute(
  bin,
  "build",
  "--sourceDir",
  "/app/source",
  "--outputDir",
  "/app/output",
);

const outputPackage = require("./output/package.json");
const declarations = [];
for (const subpath of [".", "./subroute"]) {
  for (const condition of ["import", "require"]) {
    const entry = outputPackage.exports[subpath][condition];
    const entryPath = resolve("/app/output", entry.default);
    const exports =
      condition === "import"
        ? await import(pathToFileURL(entryPath).href)
        : require(entryPath);
    if (subpath === ".") {
      assert.equal(exports.default, "compiler/default");
      assert.equal(exports.named, "compiler/named");
    } else {
      assert.equal(exports.subroute, "compiler/subroute");
    }
    const declarationPath = resolve("/app/output", entry.types);
    assert.match(
      readFileSync(declarationPath, "utf8"),
      subpath === "." ? /named/ : /subroute/,
    );
    declarations.push(declarationPath);
  }
}
execute(
  resolve(dirname(compilerManifestPath), compilerManifest.bin.tsc),
  "--ignoreConfig",
  "--noEmit",
  "--strict",
  "--target",
  "ES2022",
  "--module",
  "NodeNext",
  ...declarations,
);
console.log(
  "compiler runtime: Node 26.11.1; TypeScript 7.1.2; CLI/build, ESM/CJS and declarations OK",
);
