import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";

/**
 * Runs the `logcli` binary and writes its stdout to `outputFile`.
 *
 * The Loki queries themselves are left to logcli on purpose: its batching and
 * parallelism options are what made the extraction reliable, so they are kept
 * exactly as they were in the shell job.
 */
export type LogcliRunner = (
  args: string[],
  outputFile: string,
) => Promise<void>;

export const runLogcli: LogcliRunner = async (args, outputFile) => {
  const child = spawn("logcli", args, { stdio: ["ignore", "pipe", "inherit"] });
  const [, [code, signal]] = await Promise.all([
    pipeline(child.stdout, createWriteStream(outputFile)),
    once(child, "close") as Promise<[number | null, string | null]>,
  ]);

  if (code !== 0) {
    throw new Error(
      `logcli ${args.find((arg) => !arg.startsWith("--")) ?? ""} failed (exit code ${code}${signal ? `, signal ${signal}` : ""})`,
    );
  }
};
