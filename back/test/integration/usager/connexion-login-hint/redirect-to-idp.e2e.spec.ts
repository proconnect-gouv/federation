import { TestingBench, idpAuthorization } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-login-hint.feature#L5-L11
  it("ProConnect fournit le login_hint au FI", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Quand j'entre l'email "fia@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const { response } = await interaction.continueWithEmail("fia@fia1.fr");
    // Alors je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Et le champ identifiant correspond à "fia@fia1.fr"
    assert.equal(
      idpAuthorization(response.headers.location).login_hint,
      "fia@fia1.fr",
    );
  });
});
