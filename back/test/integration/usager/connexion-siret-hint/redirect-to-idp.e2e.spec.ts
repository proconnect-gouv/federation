import { TestingBench, idpAuthorization } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-siret-hint.feature#L4-L11
  it("Le FS fournit le siret_hint à ProConnect", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service envoie le siret_hint "21340126800130"
      siret_hint: "21340126800130",
    });
    // Quand je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const { response } = await interaction.continueWithEmail("test@fia1.fr");
    // Et je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Alors la page du FI affiche le siret_hint "21340126800130"
    assert.equal(
      idpAuthorization(response.headers.location).siret_hint,
      "21340126800130",
    );
  });
});
