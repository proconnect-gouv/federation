import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { Runner } from "./runner";

async function runInTree(files: Record<string, string>): Promise<string> {
  const cwd = process.cwd();
  const root = await mkdtemp(join(tmpdir(), "export-env-"));

  try {
    for (const [path, content] of Object.entries(files)) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
    }

    process.chdir(root);
    await Runner.run();

    return await readFile(join(root, "_doc/env-vars.md"), "utf-8");
  } finally {
    process.chdir(cwd);
    await rm(root, { force: true, recursive: true });
  }
}

describe("npm run doc:env", () => {
  it("documents the env vars read by each app config", async () => {
    const markdown = await runInTree({
      "_doc/.keep": "",
      "apps/alpha/src/config/logger.ts": [
        "timeout: parseInt(process.env",
        "    .REQUEST_TIMEOUT, 10),",
        "",
      ].join("\n"),
      "apps/alpha/src/main.ts": "process.env.NOT_A_CONFIG;\n",
      "apps/zeta/src/config/app.ts": [
        "const env = new ConfigParser(process.env, 'App');",
        "issuer: `https://${process.env.FQDN}${env.string('PREFIX')}`,",
        "",
      ].join("\n"),
      "apps/zeta/src/config/redis.ts": [
        'const env = new ConfigParser(process.env, "Redis");',
        "options: env.json(",
        "",
        "   'OPTIONS'",
        "   ),",
        "port: env.number('PORT'),",
        "",
      ].join("\n"),
    });

    assert.equal(
      markdown,
      `# Environment variables per instance

⚠️ Types are inferred from config parsing, env vars are always defined as string.

## Instances index

1. [alpha](#alpha)
2. [zeta](#zeta)

## Variables

### alpha

| Var Name        | Inferred type |
| --------------- | ------------- |
| REQUEST_TIMEOUT | string        |

### zeta

| Var Name      | Inferred type |
| ------------- | ------------- |
| App_PREFIX    | string        |
| FQDN          | string        |
| Redis_OPTIONS | json          |
| Redis_PORT    | number        |
`,
    );
  });

  it("documents no instance when no app config exists", async () => {
    const markdown = await runInTree({ "_doc/.keep": "" });

    assert.equal(
      markdown,
      `# Environment variables per instance

⚠️ Types are inferred from config parsing, env vars are always defined as string.

## Instances index

## Variables
`,
    );
  });

  it("fails when the _doc folder is missing", async () => {
    await assert.rejects(runInTree({}), { code: "ENOENT" });
  });
});
