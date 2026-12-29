export default {
  mode: "production",
  target: "node",
  entry: { esm: "./runner-esm.js", cjs: "./runner-cjs-dynamic.cjs" },
  output: { filename: "[name].cjs", chunkFilename: "[name].cjs" },
  stats: "errors-only",
};
