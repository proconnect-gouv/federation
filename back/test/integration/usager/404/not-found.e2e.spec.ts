import {
  TestingBench,
  errorPageCode,
  errorPageMessage,
  errorPageTitle,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/not-found", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/404.feature#L4-L9
  it("Je vois une page d'erreur 404", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page "/api/v2/not-found"
    const page = await bench.get("/api/v2/not-found");
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(page.text.includes('data-testid="error-section"'));
    // Et le titre de la page d'erreur est "Page non trouvée"
    assert.equal(errorPageTitle(page.text), "Page non trouvée");
    // Et le code d'erreur est "Y000404"
    assert.equal(errorPageCode(page.text), "Y000404");
    // Et le message d'erreur est "Cannot GET /api/v2/not-found"
    assert.equal(errorPageMessage(page.text), "Cannot GET /api/v2/not-found");
  });
});
