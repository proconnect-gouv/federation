import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { htmlPage, redirection, TestingBench } from "#testing";

describe("GET /authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L51-L56
  it("should show the agent the error Y000400 when the service provider sends no scope", async () => {
    await using bench = await TestingBench.createTestBench();

    const { response } = await bench.serviceProviders
      .mock_sp1({ scope: undefined })
      .authorize();

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 400,
      text: 'Pour en savoir plus sur cette erreur, consultez la page d\'aide correspondante - nouvelle fenêtre . - code erreur : Y000400 - id erreur : <uuid> - message erreur : "scope must be a string"',
      title: "Accès impossible - ProConnect",
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L59-L65
  it("should send the agent back to the service provider with invalid_request when it asks for claims without the openid scope", async () => {
    await using bench = await TestingBench.createTestBench();

    const { response } = await bench.serviceProviders
      .mock_sp1({
        claims: '{"id_token":{"amr":null}}',
        scope: "uid given_name usual_name email",
      })
      .authorize();

    assert.deepStrictEqual(redirection(response), {
      callback: "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback",
      contentType: "text/html; charset=utf-8",
      fragment: {},
      query: {
        error: "invalid_request",
        error_description:
          "openid scope must be requested when using the claims parameter",
        iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
        state: "sp-state-of-at-least-32-characters-long",
      },
      status: 303,
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L68-L74
  it("should send the agent back to the service provider with invalid_scope when it asks for belonging_population it is not allowed to", async () => {
    await using bench = await TestingBench.createTestBench();

    const { response } = await bench.serviceProviders
      .mock_sp3({
        scope: "openid uid given_name usual_name email belonging_population",
      })
      .authorize();

    assert.deepStrictEqual(redirection(response), {
      callback: "https://fsa3-low.docker.dev-franceconnect.fr/oidc-callback",
      contentType: "text/html; charset=utf-8",
      fragment: {},
      query: {
        error: "invalid_scope",
        error_description: "requested scope is not allowed",
        iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
        scope: "belonging_population",
        state: "sp-state-of-at-least-32-characters-long",
      },
      status: 303,
    });
  });
});
