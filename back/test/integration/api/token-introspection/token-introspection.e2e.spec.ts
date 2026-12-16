import {
  jwtHeader,
  jwtPayload,
  Scenario,
  tokenIntrospectionRequest,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const INTROSPECTION_JWT = "application/token-introspection+jwt";

describe("POST /api/v2/token/introspection", () => {
  Scenario("renvoie un JWT d'introspection signé en ES256", ({ I }) => {
    I.fetch("/api/v2/token/introspection", {
      method: "POST",
      headers: { accept: INTROSPECTION_JWT },
      body: new URLSearchParams(tokenIntrospectionRequest),
    });
    I.seeResponse({
      status: 200,
      headers: {
        "content-type": `${INTROSPECTION_JWT}; charset=utf-8`,
        "set-cookie": null,
      },
    });
    it("signe en ES256 un payload de ces seules propriétés", () => {
      assert.equal(jwtHeader(I.response.text).alg, "ES256");
      assert.deepEqual(Object.keys(jwtPayload(I.response.text)).sort(), [
        "aud",
        "iat",
        "iss",
        "token_introspection",
      ]);
    });
  });

  Scenario("refuse une requête sans client_id", ({ I }) => {
    I.fetch("/api/v2/token/introspection", {
      method: "POST",
      headers: { accept: INTROSPECTION_JWT },
      body: new URLSearchParams({
        token: tokenIntrospectionRequest.token,
        client_secret: tokenIntrospectionRequest.client_secret,
      }),
    });
    I.seeResponse({
      status: 400,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": null,
      },
      body: {
        error: "invalid_request",
        error_description: "no client authentication mechanism provided",
      },
    });
  });

  Scenario("refuse une requête sans client_secret", ({ I }) => {
    I.fetch("/api/v2/token/introspection", {
      method: "POST",
      headers: { accept: INTROSPECTION_JWT },
      body: new URLSearchParams({
        token: tokenIntrospectionRequest.token,
        client_id: tokenIntrospectionRequest.client_id,
      }),
    });
    I.seeResponse({
      status: 401,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": null,
      },
      body: {
        error: "invalid_client",
        error_description: "client authentication failed",
      },
    });
  });

  Scenario("refuse une requête sans token", ({ I }) => {
    I.fetch("/api/v2/token/introspection", {
      method: "POST",
      headers: { accept: INTROSPECTION_JWT },
      body: new URLSearchParams({
        client_id: tokenIntrospectionRequest.client_id,
        client_secret: tokenIntrospectionRequest.client_secret,
      }),
    });
    I.seeResponse({
      status: 400,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": null,
      },
      body: {
        error: "invalid_request",
        error_description: "missing required parameter 'token'",
      },
    });
  });

  Scenario("refuse un client_secret invalide", ({ I }) => {
    I.fetch("/api/v2/token/introspection", {
      method: "POST",
      headers: { accept: INTROSPECTION_JWT },
      body: new URLSearchParams({
        ...tokenIntrospectionRequest,
        client_secret: "invalidclientsecret",
      }),
    });
    I.seeResponse({
      status: 401,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": null,
      },
      body: {
        error: "invalid_client",
        error_description: "client authentication failed",
      },
    });
  });

  Scenario("refuse un client_id inconnu", ({ I }) => {
    I.fetch("/api/v2/token/introspection", {
      method: "POST",
      headers: { accept: INTROSPECTION_JWT },
      body: new URLSearchParams({
        ...tokenIntrospectionRequest,
        client_id: "invalidclientid",
      }),
    });
    I.seeResponse({
      status: 401,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": null,
      },
      body: {
        error: "invalid_client",
        error_description: "client authentication failed",
      },
    });
  });
});
