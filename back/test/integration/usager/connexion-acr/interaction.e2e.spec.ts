import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/interaction/:uid", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L19-L31
  // implémentation actuelle : si acr_values est transmis en parallèle d'un claim acr essential,
  // alors les valeurs fournies dans acr_values sont considérées comme « essential » également
  it("Comportement non spécifié lorsque acr_values et acr exigé demandés simultanément", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service demande un niveau de sécurité "eidas3" via acr_values
      acr_values: "eidas3",
      // Et que le fournisseur de service requiert un niveau de sécurité "eidas2"
      claims: { id_token: { acr: { essential: true, value: "eidas2" } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et je m'authentifie
    const { response } = await identityProvider.authenticate();
    // le niveau eidas3, considéré comme essential, n'est pas satisfait
    // une nouvelle authentification est demandée
    // Alors je suis redirigé vers la page interaction
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
  });
});
