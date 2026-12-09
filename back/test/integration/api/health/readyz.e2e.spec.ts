import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/readyz", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-health.feature#L29-L35
  it("readyz excludes - exclut plusieurs services de la vérification", async () => {
    await using bench = await TestingBench.create().start();
    // Etant donné que je prépare une requête "readyz-excludes"
    const readyzExcludesQuery = {
      exclude: ["api-entreprise", "hyyyperbridge"],
      verbose: "",
    };
    // Quand je lance la requête
    const response = await bench.get("/api/v2/readyz", readyzExcludesQuery);
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et le corps de la réponse contient "[+]api-entreprise excluded: ok"
    assert.ok(response.text.includes("[+]api-entreprise excluded: ok"));
    // Et le corps de la réponse contient "[+]hyyyperbridge excluded: ok"
    assert.ok(response.text.includes("[+]hyyyperbridge excluded: ok"));
    // Et le corps de la réponse contient "readyz check passed"
    assert.ok(response.text.includes("readyz check passed"));
  });
});
