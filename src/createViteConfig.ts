import { type Dirs } from "./resolveDirs.js";
import { type PackageJson } from "./packageJson.js";
import { join, relative } from "node:path";
import { defineConfig } from "vite";
import { babelPlugin } from "./plugins/babel/index.js";
import { reactPlugin } from "./plugins/react/index.js";
import { type DetectedModules } from "./detectModules.js";
import { importsPlugin } from "./plugins/imports/index.js";
import { codeEntries, type Format } from "./exports.js";

type CreateViteConfigParam = {
  dirs: Dirs;
  packageJson: PackageJson;
  modules: DetectedModules;
  test?: boolean;
  formats?: Format[];
  entries?: ReadonlySet<string>;
};

export function createViteConfig({
  dirs,
  packageJson,
  modules,
  test,
  formats = ["es", "cjs"],
  entries = codeEntries(packageJson.exports),
}: CreateViteConfigParam) {
  const { sourceDir, outDir, esmOutDir, cjsOutDir } = dirs;
  const entryPaths = new Set(
    [...entries, ...(packageJson.bin?.values() ?? [])].map((file) => join(sourceDir, file)),
  );
  const viteEntries = Object.fromEntries(
    [...entryPaths].map((file, index) => [`entry${index}`, file]),
  );

  const esmRelativeOutPath = relative(outDir, esmOutDir);
  const cjsRelativeOutPath = relative(outDir, cjsOutDir);
  const viteConfig = defineConfig({
    plugins: [
      importsPlugin(packageJson, test),
      reactPlugin({ modules }),
      babelPlugin({ packageJson, dirs, modules }),
    ],
    publicDir: false,
    root: sourceDir,
    logLevel: "silent",
    resolve: { tsconfigPaths: true },
    build: {
      outDir,
      write: true,
      minify: false,
      emptyOutDir: false,
      sourcemap: true,
      assetsInlineLimit: 0,
      terserOptions: {
        compress: false,
        mangle: false,
      },
      lib: {
        entry: viteEntries,
        formats,
        fileName: (format, entryName) => {
          const entrypoint = viteEntries[entryName];
          if (!entrypoint) {
            const noExt = entryName.replace(/\.[^.]+$/, "");
            if (format === "es") {
              return join(esmRelativeOutPath, `${noExt}.mjs`);
            } else {
              return join(cjsRelativeOutPath, `${noExt}.js`);
            }
          }

          if (format === "es") {
            return join(
              esmRelativeOutPath,
              relative(sourceDir, entrypoint).replace(/\.[^.]+$/, "") + ".mjs",
            );
          } else {
            return join(
              cjsRelativeOutPath,
              relative(sourceDir, entrypoint).replace(/\.[^.]+$/, "") + ".js",
            );
          }
        },
      },
      rolldownOptions: {
        output: {
          preserveModulesRoot: sourceDir,
          exports: "named",
          preserveModules: true,
          strict: true,
        },
      },
    },
  });

  return { viteConfig };
}
