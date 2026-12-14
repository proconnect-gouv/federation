import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/", () => {
  it("should redirect permanently to the default redirect uri when the root is requested", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();

    const response = await bench.agent.get("/api/v2/");

    assert.deepEqual(
      { location: response.headers.location, status: response.status },
      { location: "https://www.proconnect.gouv.fr", status: 301 },
    );
  });
});
