import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { runLogcli } from "./logcli.ts";

let dir: string;
let path: string | undefined;

/** Puts a fake `logcli` shell script first in the PATH. */
async function fakeLogcli(script: string): Promise<void> {
  const bin = join(dir, "logcli");
  await writeFile(bin, `#!/bin/sh\n${script}\n`);
  await chmod(bin, 0o755);
  process.env["PATH"] = `${dir}${delimiter}${path}`;
}

describe("runLogcli", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "statisticat-logcli-"));
    path = process.env["PATH"];
  });

  afterEach(async () => {
    process.env["PATH"] = path;
    await rm(dir, { recursive: true, force: true });
  });

  it("runs logcli quietly and writes its stdout to the file", async () => {
    await fakeLogcli('echo "request sent to Loki" >&2\necho "$@"');
    const output = join(dir, "out.txt");

    await runLogcli(["query", '{app="a"}'], output);

    assert.equal(await readFile(output, "utf8"), '--quiet query {app="a"}\n');
  });

  it("shows the end of logcli stderr when it fails", async () => {
    await fakeLogcli('echo "first" >&2\necho "Query failed: 502" >&2\nexit 3');

    await assert.rejects(
      runLogcli(["instant-query", "sum(x)"], join(dir, "out.txt")),
      {
        message:
          "logcli instant-query failed (exit code 3)\nfirst\nQuery failed: 502",
      },
    );
  });
});
