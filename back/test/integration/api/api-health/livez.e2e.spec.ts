import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TestingBench } from "#testing";

describe("GET /livez", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-health.feature#L5-L9
  it("should answer ok when the app is up", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request.get("/livez");

    assert.deepStrictEqual(
      { status: response.status, text: response.text },
      { status: 200, text: "ok" },
    );
  });
});
