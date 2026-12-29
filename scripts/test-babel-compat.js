import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

function run(command, args, cwd = projectRoot) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed${result.signal ? ` with signal ${result.signal}` : ""}`,
    );
  }
}

run(pnpm, ["build"]);
const workspaceDir = resolve(projectRoot, "e2e/babel");
run(pnpm, ["install", "--frozen-lockfile", "--strict-peer-dependencies"], workspaceDir);

for (const version of ["7.29.7", "8.0.7"]) {
  console.log(`\nTesting Babel ${version}`);
  run(process.execPath, ["--test", "compat.test.js"], resolve(workspaceDir, version));
}
