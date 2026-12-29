const assert = require("node:assert/strict");
const library = require("smartbundle-react-matrix");
const jsxLibrary = require("smartbundle-react-matrix/jsx");
const manifest = require("smartbundle-react-matrix/package.json");
const assertRuntime = require("./assert-runtime.cjs");

assert.ok(
  require.resolve("smartbundle-react-matrix")
    .endsWith(manifest.exports["."].require.default.slice(1)),
);
assert.ok(
  require.resolve("smartbundle-react-matrix/jsx")
    .endsWith(manifest.exports["./jsx"].require.default.slice(1)),
);
assertRuntime(library, jsxLibrary);
