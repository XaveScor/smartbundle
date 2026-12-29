import { expect, test } from "vitest";
import { value } from "./index.js";

test("runs with the installed SmartBundle Vite configuration", () => {
  expect(value).toBe(42);
});
