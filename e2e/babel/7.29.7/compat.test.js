import { createRequire } from "node:module";
import { run } from "smartbundle";
import { testCompatibility } from "../compat.js";

const require = createRequire(import.meta.url);
testCompatibility(import.meta.dirname, { esm: run, cjs: require("smartbundle").run });
