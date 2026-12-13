import { MOCK_SP_QUERY, TestingBench, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize/:uid", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-fi-non-signé.feature#L3-L9
  it("Connexion OK", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "par défaut"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et j'entre l'email "test@fia2.fr"
    // Et je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia2.fr");
    // Alors je m'authentifie
    const { response } = await identityProvider.authenticate();
    // Et je suis redirigé vers la page fournisseur de service "par défaut"
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
  });
});
