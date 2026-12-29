import { expect, test } from "vitest";
import { resolve } from "node:path";
import { findTypingsNames } from "./findTypingsNames.js";

test("finds packages through nested ESM declaration imports", () => {
  const entrypoint = resolve("level1/index.d.mts");
  const declarations = new Map([
    [entrypoint, ["./level2/value.mjs"]],
    [resolve("level1/level2/value.d.mts"), ["external-package/subpath", "../index.mjs"]],
    [resolve("level1/unreachable.d.mts"), ["unreachable-package"]],
  ]);
  expect(findTypingsNames(declarations, [entrypoint], ".d.mts")).toEqual(
    new Set(["external-package/subpath"]),
  );
});
