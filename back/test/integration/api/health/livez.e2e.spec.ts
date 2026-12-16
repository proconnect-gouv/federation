import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/livez", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-health.feature#L5-L9
  it("livez - répond ok", async () => {
    await using bench = await TestingBench.create().start();
    // Etant donné que je prépare une requête "livez"
    // Quand je lance la requête
    const response = await bench.get("/api/v2/livez");
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et le corps de la réponse est "ok"
    assert.equal(response.text, "ok");
  });
});
