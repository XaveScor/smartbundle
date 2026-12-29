import { defaultExclude, defineConfig, mergeConfig } from "vitest/config";
import { directorySnapshots } from "vitest-directory-snapshot/config";
import { defineViteConfig } from "./src/index.js";

export default defineConfig(async () => {
  const viteConfig = await defineViteConfig();
  return mergeConfig(
    viteConfig,
    defineConfig({
      plugins: [directorySnapshots()],
      test: {
        // test:babel-compat runs these fixtures with node:test.
        exclude: [...defaultExclude, "e2e/babel/*/compat.test.js"],
        testTimeout: 20_000,
        globals: true,
        coverage: {
          provider: "v8",
          reportsDirectory: "coverage",
          include: ["src/**/*.ts"],
          exclude: [
            "src/**/*.test.ts",
            "src/test-utils.ts",
            "src/fixtures/**",
            "src/__dir_snapshots__/**",
          ],
          reporter: ["text", "html", "lcov"],
        },
        typecheck: {
          enabled: true,
        },
      },
    }),
  );
});
