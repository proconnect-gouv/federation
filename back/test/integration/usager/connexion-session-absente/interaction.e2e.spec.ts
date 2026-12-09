import { TestingBench, clearCookies, errorPageCode, pagePath } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/interaction/:uid", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-session-absente.feature#L24-L31
  it("Erreur lors de la connexion - session absente sur page interaction", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "par défaut"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que je suis redirigé vers la page interaction
    assert.ok(
      interaction.response.text.includes(
        'data-testid="interaction-connection-button"',
      ),
    );
    // Quand je supprime les cookies AgentConnect
    clearCookies(bench.agent);
    // Et je rafraîchis la page
    const page = await serviceProvider.get(pagePath(interaction.response));
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(page.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "oidc-provider-error:session-not-found"
    assert.equal(
      errorPageCode(page.text),
      "oidc-provider-error:session-not-found",
    );
  });
});
