const readCjs = require("./cjs.cjs");

module.exports = async function readCjsDynamic() {
  const cjs = readCjs();
  const root = await import("smartbundle-consumer-lib");
  const subpath = await import("smartbundle-consumer-lib/subpath");
  const defaultOnly = await import("smartbundle-consumer-lib/default-only");
  const namedOnly = await import("smartbundle-consumer-lib/named-only");
  await import("smartbundle-consumer-lib/dynamic-effect");
  return {
    ...cjs,
    dynamic: {
      root: [root.default, root.named],
      subpath: [subpath.default, subpath.named],
      onlyDefault: defaultOnly.default,
      onlyNamed: namedOnly.named,
    },
  };
};
