import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/readyz/:check", () => {
  it("should report a healthy check as ok", async () => {
    await using bench = await TestingBench.create().start();
    const response = await bench.get("/api/v2/readyz/mongodb");
    assert.equal(response.status, 200);
    assert.equal(response.text, "[+]mongodb ok");
  });
});
