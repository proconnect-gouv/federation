import {
  TestingBench,
  clearCookies,
  errorPageCode,
  idpAuthorization,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/oidc-callback", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-session-absente.feature#L33-L43
  it("Erreur lors de la connexion - session absente au retour du FI", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que je suis redirigé vers la page interaction
    assert.ok(
      interaction.response.text.includes(
        'data-testid="interaction-connection-button"',
      ),
    );
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(identityProvider.response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Et que je supprime les cookies AgentConnect
    clearCookies(bench.agent);
    // Quand je m'authentifie
    const { response } = await identityProvider.authenticate();
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "oidc-provider-error:session-not-found"
    assert.equal(
      errorPageCode(response.text),
      "oidc-provider-error:session-not-found",
    );
  });
});
