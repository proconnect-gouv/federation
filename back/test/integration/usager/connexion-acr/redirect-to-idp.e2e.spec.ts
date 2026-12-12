import { TestingBench, idpAuthorization } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L105-L111
  it("le FI n'est pas MFA-compliant mais j'utilise un e-mail passe-droit", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "acr" avec les valeurs "eidas0 eidas0-mfa"
      claims: {
        id_token: {
          acr: { essential: true, values: ["eidas0", "eidas0-mfa"] },
        },
      },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test+mfa@fia2.fr"
    // Quand je clique sur le bouton de connexion
    const { response } =
      await interaction.continueWithEmail("test+mfa@fia2.fr");
    // Alors la page du FI affiche requestedAcrs "eidas0 eidas0-mfa"
    const idpRequest = idpAuthorization(response.headers.location);
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      {
        acr_values: null,
        claims: {
          id_token: {
            amr: null,
            acr: { essential: true, values: ["eidas0", "eidas0-mfa"] },
          },
        },
      },
    );
  });
});
