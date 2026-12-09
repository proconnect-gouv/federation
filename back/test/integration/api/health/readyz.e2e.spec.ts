import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/readyz", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/api/api-health.feature#L12-L16
  it("readyz - répond ok quand tous les services sont disponibles", async () => {
    await using bench = await TestingBench.create().start();
    // Etant donné que je prépare une requête "readyz"
    // Quand je lance la requête
    const response = await bench.get("/api/v2/readyz");
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et le corps de la réponse est "ok"
    assert.equal(response.text, "ok");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/api/api-health.feature#L19-L27
  it("readyz verbose - détaille l'état de chaque service", async () => {
    await using bench = await TestingBench.create().start();
    // Etant donné que je prépare une requête "readyz-verbose"
    // Quand je lance la requête
    const response = await bench.get("/api/v2/readyz", { verbose: "" });
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et le corps de la réponse contient "[+]mongodb ok"
    // Et le corps de la réponse contient "[+]redis ok"
    // Et le corps de la réponse contient "[+]api-entreprise ok"
    // Et le corps de la réponse contient "[+]hyyyperbridge ok"
    // Et le corps de la réponse contient "readyz check passed"
    assert.equal(
      response.text,
      [
        "[+]mongodb ok",
        "[+]redis ok",
        "[+]api-entreprise ok",
        "[+]mailer ok",
        "[+]hyyyperbridge ok",
        "readyz check passed",
      ].join("\n"),
    );
  });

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
