import { nodeResolve } from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";

export default {
  input: { esm: "runner-esm.js", cjs: "runner-cjs-dynamic.cjs" },
  plugins: [nodeResolve(), commonjs()],
  output: {
    dir: "dist",
    format: "cjs",
    entryFileNames: "[name].cjs",
    chunkFileNames: "[name]-[hash].cjs",
  },
};
