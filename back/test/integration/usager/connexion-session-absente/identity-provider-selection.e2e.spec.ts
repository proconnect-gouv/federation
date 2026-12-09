import { TestingBench, clearCookies, errorPageCode } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/identity-provider-selection", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-session-absente.feature#L45-L53
  it("Erreur lors de la connexion - session absente sur la page multi FI", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@polyfi.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@polyfi.fr");
    // Quand je supprime les cookies AgentConnect
    clearCookies(bench.agent);
    // Et je rafraîchis la page
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(page.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "oidc-provider-error:session-not-found"
    assert.equal(
      errorPageCode(page.text),
      "oidc-provider-error:session-not-found",
    );
  });
});
