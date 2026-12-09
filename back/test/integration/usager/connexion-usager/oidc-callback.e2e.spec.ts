import { TestingBench, errorPageCode, idpAuthorization } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/oidc-callback", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L37-L47
  it("Connexion d'un usager - domaine email attaché non reconnu et non service public", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "albus.dumbledore@example.com"
    // Quand je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "albus.dumbledore@example.com",
    );
    // Et je suis redirigé vers la page login du fournisseur d'identité "moncomptepro"
    assert.equal(
      idpAuthorization(identityProvider.response.headers.location).origin,
      "https://moncomptepro.docker.dev-franceconnect.fr",
    );
    // Et j'utilise un compte usager d'une organisation privée
    // Et je m'authentifie
    const { response } = await identityProvider.authenticate({
      account: { siret: "41816609600069" },
    });
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500015"
    assert.equal(errorPageCode(response.text), "Y500015");
  });
});
