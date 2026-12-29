import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join, normalize, relative, sep } from "node:path";
import type { Rolldown } from "vite";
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
  const resolvedBins = await Promise.all(
    bins
      .entries()
      .map(async ([name, source]) => [name, await realpath(source).catch(() => source)] as const),
  );
  const binsBySource = Map.groupBy(resolvedBins, ([, source]) => source);
  const res = new Map<string, string>();
  for (const el of buildOutput) {
    if (el.facadeModuleId == null) {
      continue;
    }
    if (el.fileName.endsWith(".js")) {
      continue;
    }
    const sourceBins = binsBySource.get(normalize(el.facadeModuleId));
    if (!sourceBins) {
      continue;
    }
    const totalPath = relative(outBinsDir, join(outDir, el.fileName)).split(sep).join("/");
    for (const [binName] of sourceBins) {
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
