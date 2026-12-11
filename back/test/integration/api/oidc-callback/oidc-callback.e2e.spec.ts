import {
  errorPageCode,
  errorPageMessage,
  MOCK_SP_QUERY,
  TestingBench,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { oidcCallbackRequest } from "../api-common-requests";

describe("GET /api/v2/oidc-callback", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-oidc-callback.feature#L5-L17
    // Et que je retire le paramètre "state" de la requête
    {
      query: { state: undefined },
      scenario: "API oidc-callback - state manquant",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-oidc-callback.feature#L19-L31
    // Et que je mets "" dans le paramètre "state" de la requête
    { query: { state: "" }, scenario: "API oidc-callback - state vide" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-oidc-callback.feature#L33-L44
    { query: {}, scenario: "API oidc-callback - mauvais state" },
  ]) {
    it(row.scenario, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider(MOCK_SP_QUERY);
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "test@fia1.fr"
      // Et que je clique sur le bouton de connexion
      await interaction.continueWithEmail("test@fia1.fr");
      // Et que je prépare une requête "oidc-callback"
      const oidcCallbackQuery = {
        ...oidcCallbackRequest,
        ...row.query,
      };
      // Quand je lance la requête
      const response = await serviceProvider.get(
        "/api/v2/oidc-callback",
        oidcCallbackQuery,
      );
      // Alors le statut de la réponse est 400
      assert.equal(response.status, 400);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et le corps de la réponse contient une page web
      assert.ok(response.text.includes("<html"));
      // Et je suis redirigé vers la page erreur technique
      assert.ok(response.text.includes('data-testid="error-section"'));
      // Et le code d'erreur est "Y020026"
      assert.equal(errorPageCode(response.text), "Y020026");
    });
  }

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-oidc-callback.feature#L46-L62
    // Et que je retire le paramètre "code" de la requête
    {
      message: "invalid response encountered",
      query: { code: undefined },
      scenario: "API oidc-callback - code manquant",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-oidc-callback.feature#L64-L80
    // Et que je mets "" dans le paramètre "code" de la requête
    {
      message: "invalid response encountered",
      query: { code: "" },
      scenario: "API oidc-callback - code vide",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-oidc-callback.feature#L93-L108
    {
      message: "server responded with an error in the response body",
      query: {},
      scenario: "API oidc-callback - bon state mais mauvais code",
    },
  ]) {
    it(row.scenario, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider(MOCK_SP_QUERY);
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "test@fia1.fr"
      // Et que je paramètre un intercepteur pour l'appel authorize au fournisseur d'identité "par défaut"
      // Et que je clique sur le bouton de connexion
      const identityProvider =
        await interaction.continueWithEmail("test@fia1.fr");
      // Et que je prépare une requête "oidc-callback"
      const oidcCallbackQuery = {
        ...oidcCallbackRequest,
        // Et que je mets le state fourni par AC dans le paramètre "state" de la requête
        state: identityProvider.state,
        // Et que je mets "https://idp1-local.proconnect.127.0.0.1.nip.io" dans le paramètre "iss" de la requête
        iss: "https://idp1-local.proconnect.127.0.0.1.nip.io",
        ...row.query,
      };
      // Quand je lance la requête
      const response = await serviceProvider.get(
        "/api/v2/oidc-callback",
        oidcCallbackQuery,
      );
      // Alors le statut de la réponse est 400
      assert.equal(response.status, 400);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et le corps de la réponse contient une page web
      assert.ok(response.text.includes("<html"));
      // Et je suis redirigé vers la page erreur technique
      assert.ok(response.text.includes('data-testid="error-section"'));
      // Et le code d'erreur est "Y020026"
      assert.equal(errorPageCode(response.text), "Y020026");
      // Et le message d'erreur est "<message>"
      assert.equal(errorPageMessage(response.text), row.message);
    });
  }

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-oidc-callback.feature#L82-L91
  it("API oidc-callback - affichage de l'erreur remontée via le paramètre error", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider(MOCK_SP_QUERY);
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que le fournisseur d'identité renvoie l'erreur "invalid_scope" avec "your scopes are invalid"
    const idpError = {
      error: "invalid_scope",
      error_description: "your scopes are invalid",
    };
    // Et je m'authentifie
    const response = await serviceProvider.get("/api/v2/oidc-callback", {
      ...idpError,
      state: identityProvider.state,
    });
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y020032"
    assert.equal(errorPageCode(response.text), "Y020032");
    // Et le message d'erreur est "invalid_scope (your scopes are invalid)"
    assert.equal(
      errorPageMessage(response.text),
      "invalid_scope (your scopes are invalid)",
    );
  });
});
