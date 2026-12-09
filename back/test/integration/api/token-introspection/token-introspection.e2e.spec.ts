import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tokenIntrospectionRequest } from "../api-common-requests";

describe("POST /api/v2/token/introspection", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token-introspection.feature#L4-L16
  it("Cas nominal", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je prépare une requête "token-introspection"
    // Quand je lance la requête
    const response = await bench.agent
      .post("/api/v2/token/introspection")
      .type("form")
      .set({ Accept: "application/token-introspection+jwt" })
      .send(tokenIntrospectionRequest);
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et l'entête de la réponse a une propriété "content-type" égale à "application/token-introspection+jwt; charset=utf-8"
    assert.equal(
      response.headers["content-type"],
      "application/token-introspection+jwt; charset=utf-8",
    );
    // Et l'entête de la réponse n'a pas de propriété "set-cookie"
    assert.equal(response.headers["set-cookie"], undefined);
    // Et le corps de la réponse contient un JWT d'introspection
    assert.ok(response.text.length > 50);
    const [header, payload] = response.text
      .split(".")
      .slice(0, 2)
      .map((part) => JSON.parse(Buffer.from(part, "base64url").toString()));
    // Et l'entête du JWS a une propriété "alg" égale à "ES256"
    assert.equal(header.alg, "ES256");
    // Et le payload du JWT a 4 propriétés
    assert.equal(Object.keys(payload).length, 4);
    // Et le payload du JWT a une propriété "token_introspection"
    assert.ok("token_introspection" in payload);
    // Et le payload du JWT a une propriété "aud"
    assert.ok("aud" in payload);
    // Et le payload du JWT a une propriété "iat"
    assert.ok("iat" in payload);
    // Et le payload du JWT a une propriété "iss"
    assert.ok("iss" in payload);
  });

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token-introspection.feature#L18-L27
    // Et que je retire "client_id" du corps de la requête
    {
      body: { client_id: undefined },
      error: "invalid_request",
      errorDescription: "no client authentication mechanism provided",
      scenario: "client_id manquant",
      status: 400,
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token-introspection.feature#L29-L38
    // Et que je retire "client_secret" du corps de la requête
    {
      body: { client_secret: undefined },
      error: "invalid_client",
      errorDescription: "client authentication failed",
      scenario: "client_secret manquant",
      status: 401,
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token-introspection.feature#L40-L49
    // Et que je retire "token" du corps de la requête
    {
      body: { token: undefined },
      error: "invalid_request",
      errorDescription: "missing required parameter 'token'",
      scenario: "token manquant",
      status: 400,
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token-introspection.feature#L51-L60
    // Et que je mets "invalidclientsecret" dans la propriété "client_secret" du corps de la requête
    {
      body: { client_secret: "invalidclientsecret" },
      error: "invalid_client",
      errorDescription: "client authentication failed",
      scenario: "Authentification client_secret invalide",
      status: 401,
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token-introspection.feature#L62-L71
    // Et que je mets "invalidclientid" dans la propriété "client_id" du corps de la requête
    {
      body: { client_id: "invalidclientid" },
      error: "invalid_client",
      errorDescription: "client authentication failed",
      scenario: "Authentification client_id invalide",
      status: 401,
    },
  ]) {
    it(row.scenario, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "token-introspection"
      const tokenIntrospectionBody = {
        ...tokenIntrospectionRequest,
        ...row.body,
      };
      // Quand je lance la requête
      const response = await bench.agent
        .post("/api/v2/token/introspection")
        .type("form")
        .set({ Accept: "application/token-introspection+jwt" })
        .send(tokenIntrospectionBody);
      // Alors le statut de la réponse est <status>
      assert.equal(response.status, row.status);
      // Et l'entête de la réponse a une propriété "content-type" contenant "application/json"
      assert.equal(response.type, "application/json");
      // Et l'entête de la réponse n'a pas de propriété "set-cookie"
      assert.equal(response.headers["set-cookie"], undefined);
      // Et le corps de la réponse contient une erreur avec les champs error et error_description
      assert.ok("error" in response.body);
      assert.ok("error_description" in response.body);
      // Et le corps de la réponse a une propriété "error" égale à "<error>"
      assert.equal(response.body.error, row.error);
      // Et le corps de la réponse a une propriété "error_description" égale à "<errorDescription>"
      assert.equal(response.body.error_description, row.errorDescription);
    });
  }
});
