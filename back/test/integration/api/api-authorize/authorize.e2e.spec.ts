import { MongoClient } from "mongodb";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";

import { serviceProviders } from "#seed/service-providers";
import { htmlPage, redirection, TestingBench } from "#testing";

describe("GET /authorize", () => {
  const { key, redirect_uris } = serviceProviders.mock_sp1;
  const query = {
    acr_values: "eidas1",
    client_id: key,
    nonce: "nonce-of-at-least-32-characters-long",
    redirect_uri: redirect_uris[0],
    response_type: "code",
    scope: "openid email",
    state: "state-of-at-least-32-characters-long",
  };
  const iss = "https://core-fca-low.docker.dev-franceconnect.fr/api/v2";

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L47-L54
  it("should redirect to the interaction when the service provider document is complete", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request.get("/authorize").query(query);

    assert.deepStrictEqual(
      {
        location: response.headers.location.replace(/[^/]+$/, ":uid"),
        status: response.status,
      },
      { location: "/api/v2/interaction/:uid", status: 303 },
    );
  });

  it("should answer 400 when the service provider document lacks isXdaEnabled", async () => {
    await using bench = await TestingBench.createTestBench();
    const client = await MongoClient.connect(bench.mongo.getUri());
    await client
      .db()
      .collection("client")
      .updateOne({ key }, { $unset: { isXdaEnabled: "" } });
    await client.close();
    await bench.app.get(ServiceProviderAdapterMongoService).refreshCache();

    const response = await bench.request.get("/authorize").query(query);

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 400,
      text: '- code erreur : oidc-provider-rendered-error:invalid_client - id erreur : <uuid> - message erreur : "client configuration is invalid: isXdaEnabled"',
      title: "Accès impossible - ProConnect",
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L3-L17
  it("should render invalid_client without a link back when the client_id is unknown", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request
      .get("/authorize")
      .query({ ...query, client_id: "inconnu" });

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 400,
      text: '- code erreur : oidc-provider-rendered-error:invalid_client - id erreur : <uuid> - message erreur : "client is invalid"',
      title: "Accès impossible - ProConnect",
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L3-L18
  it("should render invalid_client without a link back when the service provider is deactivated", async () => {
    await using bench = await TestingBench.createTestBench();
    const client = await MongoClient.connect(bench.mongo.getUri());
    await client
      .db()
      .collection("client")
      .updateOne({ key }, { $set: { active: false } });
    await client.close();
    await bench.app.get(ServiceProviderAdapterMongoService).refreshCache();

    const response = await bench.request.get("/authorize").query(query);

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 400,
      text: '- code erreur : oidc-provider-rendered-error:invalid_client - id erreur : <uuid> - message erreur : "client is invalid"',
      title: "Accès impossible - ProConnect",
    });
  });

  for (const { given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L31-L42
    { given: { prompt: "login" } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L31-L43
    { given: { prompt: "consent" } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L31-L44
    { given: { prompt: "login consent" } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L31-L45
    { given: { prompt: "consent login" } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L73-L80
    { given: { nonce: undefined } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L82-L89
    { given: { response_mode: "fragment" } },
  ]) {
    it(`should redirect to the interaction when the query overrides ${JSON.stringify(given)}`, async () => {
      await using bench = await TestingBench.createTestBench();

      const response = await bench.request
        .get("/authorize")
        .query({ ...query, ...given });

      assert.deepStrictEqual(
        {
          location: response.headers.location.replace(/[^/]+$/, ":uid"),
          status: response.status,
        },
        { location: "/api/v2/interaction/:uid", status: 303 },
      );
    });
  }

  for (const { expected, given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L56-L69
    {
      expected: {
        error: "login_required",
        error_description: "End-User authentication is required",
      },
      given: { prompt: "none" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L56-L70
    {
      expected: {
        error: "invalid_request",
        error_description: "prompt none must only be used alone",
      },
      given: { prompt: "none login" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L56-L71
    {
      expected: {
        error: "invalid_request",
        error_description: "prompt none must only be used alone",
      },
      given: { prompt: "none consent" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L91-L105
    {
      expected: {
        error: "invalid_request",
        error_description:
          "code_challenge must be provided with code_challenge_method",
      },
      given: { code_challenge: "", code_challenge_method: "S256" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L91-L106
    {
      expected: {
        error: "invalid_request",
        error_description:
          "code_challenge must be a string with a minimum length of 43 characters",
      },
      given: {
        code_challenge: "Petit code challenge",
        code_challenge_method: "S256",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L91-L107
    {
      expected: {
        error: "invalid_request",
        error_description: "code_challenge contains invalid characters",
      },
      given: {
        code_challenge: "Code challenge accentué d'au moins 43 caractères",
        code_challenge_method: "S256",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L109-L123
    {
      expected: {
        error: "invalid_request",
        error_description:
          "plain code_challenge_method fallback disabled, code_challenge_method must be provided",
      },
      given: {
        code_challenge: "test_challenge_qui_fait_au_moins_43_caracteres",
        code_challenge_method: "",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L109-L124
    {
      expected: {
        error: "invalid_request",
        error_description: "not supported value of code_challenge_method",
      },
      given: {
        code_challenge: "test_challenge_qui_fait_au_moins_43_caracteres",
        code_challenge_method: "plain",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L126-L139
    {
      expected: {
        error: "invalid_request",
        error_description: "missing required parameter 'response_type'",
      },
      given: { response_type: "" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L126-L140
    {
      expected: {
        error: "unsupported_response_type",
        error_description: "unsupported response_type requested",
      },
      given: { response_type: "inconnu" },
    },
  ]) {
    it(`should redirect ${expected.error} to the service provider when the query overrides ${JSON.stringify(given)}`, async () => {
      await using bench = await TestingBench.createTestBench();

      const response = await bench.request
        .get("/authorize")
        .query({ ...query, ...given });

      assert.deepStrictEqual(redirection(response), {
        callback: query.redirect_uri,
        contentType: "text/html; charset=utf-8",
        fragment: {},
        query: { ...expected, iss, state: query.state },
        status: 303,
      });
    });
  }

  // D'après la spécification si response_type contient token ou id_token,
  // le FI doit renvoyer un fragment dans le cas passant ou lors d'une erreur
  // https://openid.net/specs/oauth-v2-multiple-response-types-1_0-09.html#rfc.section.5
  for (const { given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L145-L158
    { given: { response_type: "id_token" } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L145-L159
    { given: { response_type: "id_token token" } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L145-L160
    { given: { response_type: "code id_token" } },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L145-L161
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-authorize.feature#L145-L162
    { given: { response_type: "code token" } },
  ]) {
    it(`should redirect unsupported_response_type in the fragment when the query overrides ${JSON.stringify(given)}`, async () => {
      await using bench = await TestingBench.createTestBench();

      const response = await bench.request
        .get("/authorize")
        .query({ ...query, ...given });

      assert.deepStrictEqual(redirection(response), {
        callback: query.redirect_uri,
        contentType: "text/html; charset=utf-8",
        fragment: {
          error: "unsupported_response_type",
          error_description: "unsupported response_type requested",
          iss,
          state: query.state,
        },
        query: {},
        status: 303,
      });
    });
  }
});
