import { errorPageCode, MOCK_SP_QUERY, TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-redirect-to-idp.feature#L4-L13
  it("API redirect-to-idp - Not valid CSRF token", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider(MOCK_SP_QUERY);
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que je suis redirigé vers la page interaction
    assert.ok(
      interaction.response.text.includes(
        'data-testid="interaction-connection-button"',
      ),
    );
    // Et que je prépare une requête "redirect-to-idp"
    const redirectToIdpBody = {
      email: "test@fia1.fr",
      scope: "openid profile",
      acr_values: "eidas1",
      csrfToken:
        "3f42c6c16ef2f1fc63ae9f8ee85b476819e204c91cdb68f39be01ed3faec42f2",
    };
    // Quand je lance la requête
    const response = await serviceProvider.agent
      .post("/api/v2/redirect-to-idp")
      .type("form")
      .send(redirectToIdpBody);
    // Alors l'entête de la réponse a une propriété "content-type" contenant "text/html"
    assert.equal(response.type, "text/html");
    // Et le corps de la réponse contient une page web
    assert.ok(response.text.includes("<html"));
    // Et je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y470001"
    assert.equal(errorPageCode(response.text), "Y470001");
  });
});
