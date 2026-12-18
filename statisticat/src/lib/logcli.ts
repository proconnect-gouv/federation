import { spawn } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

/** Lines of logcli stderr shown when it fails. */
const STDERR_TAIL_LINES = 20;

/**
 * Runs the `logcli` binary and writes its stdout to `outputFile`.
 *
 * The Loki queries themselves are left to logcli on purpose: its batching and
 * parallelism options are what made the extraction reliable, so they are kept
 * exactly as they were in the shell job.
 *
 * logcli is run with `--quiet` and its stderr is kept out of the job logs:
 * otherwise it logs every request it sends to Loki (hundreds per day with
 * `--parallel-duration=1m`). Its last stderr lines are shown if it fails.
 */
export type LogcliRunner = (
  args: string[],
  outputFile: string,
) => Promise<void>;

export const runLogcli: LogcliRunner = async (args, outputFile) => {
  const child = spawn("logcli", ["--quiet", ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-64 * 1024);
  });
  const [, [code, signal]] = await Promise.all([
    pipeline(child.stdout, createWriteStream(outputFile)),
    once(child, "close") as Promise<[number | null, string | null]>,
  ]);

  if (code !== 0) {
    const tail = stderr.trimEnd().split("\n").slice(-STDERR_TAIL_LINES);
    throw new Error(
      [
        `logcli ${args.find((arg) => !arg.startsWith("--")) ?? ""} failed (exit code ${code}${signal ? `, signal ${signal}` : ""})`,
        ...tail,
      ].join("\n"),
    );
  }
};
