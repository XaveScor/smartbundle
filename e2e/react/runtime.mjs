import assert from "node:assert/strict";
import * as library from "smartbundle-react-matrix";
import * as jsxLibrary from "smartbundle-react-matrix/jsx";
import manifest from "smartbundle-react-matrix/package.json" with { type: "json" };
import assertRuntime from "./assert-runtime.cjs";

assert.ok(
  import.meta.resolve("smartbundle-react-matrix")
    .endsWith(manifest.exports["."].import.default.slice(1)),
);
assert.ok(
  import.meta.resolve("smartbundle-react-matrix/jsx")
    .endsWith(manifest.exports["./jsx"].import.default.slice(1)),
);
assertRuntime(library, jsxLibrary);
