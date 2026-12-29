import rootDefault, { named as rootNamed } from "smartbundle-consumer-lib";
import subDefault, { named as subNamed } from "smartbundle-consumer-lib/subpath";
import onlyDefault from "smartbundle-consumer-lib/default-only";
import { named as onlyNamed } from "smartbundle-consumer-lib/named-only";
import "smartbundle-consumer-lib/effect";

export async function readEsm() {
  const root = await import("smartbundle-consumer-lib");
  const subpath = await import("smartbundle-consumer-lib/subpath");
  const defaultOnly = await import("smartbundle-consumer-lib/default-only");
  const namedOnly = await import("smartbundle-consumer-lib/named-only");
  await import("smartbundle-consumer-lib/dynamic-effect");
  return {
    root: [rootDefault, rootNamed],
    subpath: [subDefault, subNamed],
    onlyDefault,
    onlyNamed,
    dynamic: {
      root: [root.default, root.named],
      subpath: [subpath.default, subpath.named],
      onlyDefault: defaultOnly.default,
      onlyNamed: namedOnly.named,
    },
    sideEffect: globalThis.__smartbundleStaticEffect === true,
    lazyEffect: globalThis.__smartbundleDynamicEffect === true,
  };
}
