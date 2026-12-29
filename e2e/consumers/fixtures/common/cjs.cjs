const root = require("smartbundle-consumer-lib");
const subpath = require("smartbundle-consumer-lib/subpath");
const onlyDefault = require("smartbundle-consumer-lib/default-only").default;
const onlyNamed = require("smartbundle-consumer-lib/named-only").named;
require("smartbundle-consumer-lib/effect");

module.exports = function readCjs() {
  require("smartbundle-consumer-lib/dynamic-effect");
  return {
    root: [root.default, root.named],
    subpath: [subpath.default, subpath.named],
    onlyDefault,
    onlyNamed,
    sideEffect: globalThis.__smartbundleStaticEffect === true,
    lazyEffect: globalThis.__smartbundleDynamicEffect === true,
  };
};
