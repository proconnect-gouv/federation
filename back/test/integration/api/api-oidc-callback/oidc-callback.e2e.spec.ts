import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { htmlPage, TestingBench } from "#testing";

describe("GET /oidc-callback", () => {
  for (const state of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-oidc-callback.feature#L5-L17
    undefined,
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-oidc-callback.feature#L19-L31
    "",
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-oidc-callback.feature#L33-L44
    "state-the-core-never-sent",
  ]) {
    it(`should render the technical error page Y020026 when the identity provider calls back with state ${JSON.stringify(state)}`, async () => {
      await using bench = await TestingBench.createTestBench();
      const { session } = await bench.serviceProviders
        .mock_sp1()
        .redirectToIdp();

      const response = await session.agent
        .get("/oidc-callback")
        .query({ code: "code-the-identity-provider-never-issued", state });

      assert.deepStrictEqual(htmlPage(response), {
        contentType: "text/html; charset=utf-8",
        status: 400,
        text: `Accès impossible Erreur technique sur le serveur d'authentification. Veuillez réessayer de vous connecter. Si le problème persiste, vous pouvez signaler l'erreur à votre portail de connexion à l'adresse suivante : support+federation@proconnect.gouv.fr - timestamp : <timestamp> - fournisseur d'identité : fia1-low - nom de l'erreur ProConnect : OidcClientTokenFailedException - code erreur : Y020026 (OidcClientTokenFailedException) - id erreur : <uuid> - message erreur : "invalid response encountered" Réessayer de vous connecter`,
        title: "Accès impossible - ProConnect",
      });
    });
  }

  for (const { expected, given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-oidc-callback.feature#L46-L62
    {
      expected: { errorMessage: "invalid response encountered" },
      given: { code: undefined },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-oidc-callback.feature#L64-L80
    {
      expected: { errorMessage: "invalid response encountered" },
      given: { code: "" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-oidc-callback.feature#L93-L108
    {
      expected: {
        errorMessage: "server responded with an error in the response body",
      },
      given: { code: "code-the-identity-provider-never-issued" },
    },
  ]) {
    it(`should render the technical error page Y020026 when the identity provider calls back with the state the core sent and code ${JSON.stringify(given.code)}`, async () => {
      await using bench = await TestingBench.createTestBench();
      const { idpRedirection, session } = await bench.serviceProviders
        .mock_sp1()
        .redirectToIdp();

      const response = await session.agent.get("/oidc-callback").query({
        code: given.code,
        state: idpRedirection.query.state,
      });

      assert.deepStrictEqual(htmlPage(response), {
        contentType: "text/html; charset=utf-8",
        status: 400,
        text: `Accès impossible Erreur technique sur le serveur d'authentification. Veuillez réessayer de vous connecter. Si le problème persiste, vous pouvez signaler l'erreur à votre portail de connexion à l'adresse suivante : support+federation@proconnect.gouv.fr - timestamp : <timestamp> - fournisseur d'identité : fia1-low - nom de l'erreur ProConnect : OidcClientTokenFailedException - code erreur : Y020026 (OidcClientTokenFailedException) - id erreur : <uuid> - message erreur : "${expected.errorMessage}" Réessayer de vous connecter`,
        title: "Accès impossible - ProConnect",
      });
    });
  }

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-oidc-callback.feature#L82-L91
  it("should render the technical error page Y020032 when the identity provider calls back with an error", async () => {
    await using bench = await TestingBench.createTestBench();
    const { idpRedirection, session } = await bench.serviceProviders
      .mock_sp1()
      .redirectToIdp();

    const response = await session.agent.get("/oidc-callback").query({
      error: "invalid_scope",
      error_description: "your scopes are invalid",
      state: idpRedirection.query.state,
    });

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 502,
      text: `Accès impossible Erreur technique sur le serveur d'authentification. Veuillez réessayer de vous connecter. Si le problème persiste, vous pouvez signaler l'erreur à votre portail de connexion à l'adresse suivante : support+federation@proconnect.gouv.fr - timestamp : <timestamp> - fournisseur d'identité : fia1-low - nom de l'erreur ProConnect : AuthorizationResponseErrorException - code erreur : Y020032 (AuthorizationResponseErrorException) - id erreur : <uuid> - message erreur : "invalid_scope (your scopes are invalid)" Réessayer de vous connecter`,
      title: "Accès impossible - ProConnect",
    });
  });
});
