import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join, normalize, relative, sep } from "node:path";
import type { Rolldown } from "vite";
import { reverseMap } from "./utils.js";
import { okLog } from "../log.js";
import { BuildError } from "../error.js";

type BinsTaskOption = {
  buildOutput: Rolldown.OutputChunk[];
  bins: Map<string, string>;
  outBinsDir: string;
  outDir: string;
};

export async function binsTask({ buildOutput, bins, outBinsDir, outDir }: BinsTaskOption) {
  if (bins.size === 0) {
    return new Map<string, string>();
  }
  await mkdir(outBinsDir, { recursive: true });
  const reversedEntrypoints = reverseMap(
    new Map(
      await Promise.all(
        Array.from(
          bins,
          async ([name, source]) => [name, await realpath(source).catch(() => source)] as const,
        ),
      ),
    ),
  );
  const res = new Map<string, string>();
  for (const el of buildOutput) {
    if (el.facadeModuleId == null) {
      continue;
    }
    if (el.fileName.endsWith(".js")) {
      continue;
    }
    const binsNames = reversedEntrypoints.get(normalize(el.facadeModuleId));
    if (!binsNames) {
      continue;
    }
    for (const binName of binsNames) {
      const totalPath = relative(outBinsDir, join(outDir, el.fileName)).split(sep).join("/");
      const execPath = join(outBinsDir, `${binName}.js`);
      await writeFile(
        execPath,
        `#!/usr/bin/env node
import(${JSON.stringify(totalPath)});
`,
        { mode: 0o755 },
      );
      res.set(relative(outDir, execPath).split(sep).join("/"), binName);
    }
  }

  if (res.size !== bins.size) {
    const builtNames = new Set(res.values());
    const missingNames = [...bins.keys()].filter((name) => !builtNames.has(name));
    throw new BuildError(`Cannot find output chunks for bins: ${missingNames.join(", ")}`);
  }

  if (res.size) {
    okLog("Bin:", [...res.values()].join(", "));
  }

  return res;
}
