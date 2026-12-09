import { TestingBench, buttonLabels, pagePath } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/rie-idp-warning", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/87ece3a44516d099ffc12d84066fb5bee20d2033/quality/cypress/integration/usager/xda.feature#L120-L126
  it("Le bouton Vérifier depuis le poste sécurisé n'est pas affiché si le FS n'a pas activé l'authentification cross-device", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que la base de données est réinitialisée
    // Etant donné que je navigue sur la page fournisseur de service "second FS"
    const serviceProvider = bench.visitServiceProvider(
      {},
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "xda@fi-rie.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("xda@fi-rie.fr");
    // Alors la page d'avertissement d'utilisation du hybridge s'affiche
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.equal(page.status, 200);
    assert.equal(pagePath(page), "/api/v2/rie-idp-warning");
    // Et le bouton "Vérifier depuis le poste sécurisé" n'est pas affiché
    assert.ok(
      !buttonLabels(page.text).includes("Vérifier depuis le poste sécurisé"),
    );
  });
});
