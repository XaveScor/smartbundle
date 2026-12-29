import { build, type UserConfig, type Rolldown } from "vite";
import { errors } from "../errors.js";
import { okLog } from "../log.js";
import { BuildError } from "../error.js";
import { PrettyError } from "../PrettyErrors.js";
import type { PackageJson } from "../packageJson.js";
import type { Dirs } from "../resolveDirs.js";
import { formatTopLevelAwaitError } from "./topLevelAwaitError.js";

type ViteTaskParams = {
  viteConfig: UserConfig;
  dirs: Dirs;
  packageJson: PackageJson;
};

type BuildSuccess = {
  error: false;
  output: Rolldown.OutputChunk[];
};
type BuildErrorType = {
  error: true;
  errors: Array<string | PrettyError>;
};

type BuildResult = BuildSuccess | BuildErrorType;

function formatBuildError(error: Rolldown.RolldownError) {
  const details = [`${error.plugin ? `[${error.plugin}] ` : ""}${error.message}`];
  if (error.loc) {
    const position = [error.loc.line, error.loc.column].filter((value) => value != null).join(":");
    details.push(`${error.loc.file ?? ""}${position ? `:${position}` : ""}`);
  }
  if (error.frame) {
    details.push(error.frame);
  }
  return details.join("\n");
}

async function buildVite({ viteConfig, dirs, packageJson }: ViteTaskParams): Promise<BuildResult> {
  try {
    const result = await build(viteConfig);
    if (!Array.isArray(result) && !("output" in result)) {
      return {
        error: true,
        errors: [errors.rollupError],
      };
    }

    const outputs = Array.isArray(result) ? result : [result];
    return {
      error: false,
      output: outputs.flatMap((x) => x.output.filter((x) => x.type === "chunk")),
    };
  } catch (e) {
    if (e instanceof PrettyError) {
      return {
        error: true,
        errors: [e],
      };
    }
    if (e instanceof Error) {
      const nested = (e as Error & { errors?: unknown[] }).errors;
      const hasNested = nested?.length && nested.every((error) => error instanceof Error);
      const failures: Rolldown.RolldownError[] = hasNested ? nested : [e];
      const lib = viteConfig.build?.lib;
      const messages: string[] = [];
      const topLevelAwaits: Rolldown.RolldownError[] = [];
      for (const error of failures) {
        if (lib && lib.formats?.includes("cjs") && error.code === "INVALID_TLA_FORMAT") {
          topLevelAwaits.push(error);
        } else {
          messages.push(hasNested ? formatBuildError(error) : error.message);
        }
      }
      if (topLevelAwaits.length) {
        messages.push(await formatTopLevelAwaitError(topLevelAwaits, dirs, packageJson));
      }
      return { error: true, errors: messages };
    }
  }
  return {
    error: true,
    errors: [errors.rollupError],
  };
}

export async function viteTask(params: ViteTaskParams) {
  const outputs = await buildVite(params);
  if (outputs.error) {
    throw outputs.errors.map((e) => (e instanceof PrettyError ? e : new BuildError(e)));
  }

  okLog("Vite");
  return outputs.output;
}
