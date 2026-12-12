import { serviceProviders } from "#seed/service-providers";
import { TestingBench, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize/:uid", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L49-L57
  it("Connexion d'un usager - domaine email attaché non reconnu et non service public mais FS acceptant le privé", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "acceptant le privé"
    const serviceProvider = bench.visitServiceProvider(
      {},
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "albus.dumbledore@example.com"
    // Quand je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "albus.dumbledore@example.com",
    );
    // Et j'utilise un compte usager d'une organisation privée
    // Et je m'authentifie
    const { response } = await identityProvider.authenticate({
      account: { siret: "41816609600069" },
    });
    // Alors je suis redirigé vers la page fournisseur de service "acceptant le privé"
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
  });
});
