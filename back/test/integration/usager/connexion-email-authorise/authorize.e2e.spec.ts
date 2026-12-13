import { TestingBench, errorPageCode } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-authorise.feature#L23-L33
  it("Connexion à un FS qui limite les email avec un email non authorisé après une connexion réussie", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@example.com"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@example.com");
    // Et que je m'authentifie
    await identityProvider.authenticate();
    // Et que je navigue sur la page fournisseur de service "avec une restriction de domaine email attaché"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service requiert l'accès aux informations du scope "obligatoires"
        scope: "openid uid given_name usual_name email",
      },
      { serviceProvider: "FSA3-LOW" },
    );
    // Et que je clique sur le bouton ProConnect
    const { response } = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500025"
    assert.equal(errorPageCode(response.text), "Y500025");
  });
});
