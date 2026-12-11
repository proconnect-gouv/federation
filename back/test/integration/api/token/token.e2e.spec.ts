import { MOCK_SP_QUERY, TestingBench } from "#testing";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  tokenFromRefreshTokenRequest,
  tokenPkceRequest,
  tokenRequest,
} from "../api-common-requests";

describe("POST /api/v2/token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L5-L33
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L46-L74
  it("API token - cas nominal", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      ...MOCK_SP_QUERY,
      // Et que je paramètre un intercepteur pour l'appel à la redirect_uri du fournisseur de service "par défaut"
      // Et que le fournisseur de service demande un niveau de sécurité "eidas1" via acr_values
      acr_values: "eidas1",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      acr: "eidas1",
      amr: ["pwd"],
    });
    // Et que je prépare une requête "token"
    const tokenBody = {
      ...tokenRequest,
      // Et que je mets le code renvoyé par PC au FS dans la propriété "code" du corps de la requête
      code: signedIn.code,
    };
    // Quand je lance la requête
    const response = await serviceProvider.agent
      .post("/api/v2/token")
      .type("form")
      .send(tokenBody);
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et l'entête de la réponse a une propriété "content-type" contenant "application/json"
    assert.equal(response.type, "application/json");
    // Et l'entête de la réponse n'a pas de propriété "set-cookie"
    assert.equal(response.headers["set-cookie"], undefined);
    // Et le corps de la réponse a 6 propriétés
    assert.equal(Object.keys(response.body).length, 6);
    // Et le corps de la réponse a une propriété "access_token"
    assert.ok("access_token" in response.body);
    // Et le corps de la réponse a une propriété "refresh_token"
    assert.ok("refresh_token" in response.body);
    // Et le corps de la réponse a une propriété "expires_in" égale à 3600
    assert.equal(response.body.expires_in, 3600);
    // Et le corps de la réponse a une propriété "id_token"
    assert.ok("id_token" in response.body);
    // Et le corps de la réponse a une propriété "scope"
    assert.ok("scope" in response.body);
    // Et le corps de la réponse a une propriété "token_type" égale à "Bearer"
    assert.equal(response.body.token_type, "Bearer");
    // Et le corps de la réponse contient le JWT id_token pour le FS
    assert.ok(response.body.id_token.length > 450);
    const [header, payload] = response.body.id_token
      .split(".")
      .slice(0, 2)
      .map((part) => JSON.parse(Buffer.from(part, "base64url").toString()));
    // Et le JWT n'est pas chiffré
    assert.equal(response.body.id_token.split(".").length, 3);
    // Et l'entête du JWS a une propriété "alg" égale à "HS256"
    assert.equal(header.alg, "HS256");
    // Et le payload du JWT a une propriété "sub"
    assert.ok("sub" in payload);
    // Et le payload du JWT a une propriété "acr" égale à "eidas1"
    assert.equal(payload.acr, "eidas1");
    // Et le payload du JWT a une propriété "amr"
    assert.ok("amr" in payload);
    // Et le payload du JWT a une propriété "nonce"
    assert.ok("nonce" in payload);
    // Et le payload du JWT a une propriété "iss" égale à "https://federation-local.proconnect.127.0.0.1.nip.io/api/v2"
    assert.equal(
      payload.iss,
      "https://federation-local.proconnect.127.0.0.1.nip.io/api/v2",
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L35-L44
  it("API token - code invalide", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je prépare une requête "token"
    const tokenBody = {
      ...tokenRequest,
      // Et que je mets "invalid-code" dans la propriété "code" du corps de la requête
      code: "invalid-code",
    };
    // Quand je lance la requête
    const response = await bench.agent
      .post("/api/v2/token")
      .type("form")
      .send(tokenBody);
    // Alors le statut de la réponse est 400
    assert.equal(response.status, 400);
    // Et l'entête de la réponse a une propriété "content-type" contenant "application/json"
    assert.equal(response.type, "application/json");
    // Et l'entête de la réponse n'a pas de propriété "set-cookie"
    assert.equal(response.headers["set-cookie"], undefined);
    // Et le corps de la réponse contient une erreur avec les champs error et error_description
    assert.ok("error" in response.body);
    assert.ok("error_description" in response.body);
    // Et le corps de la réponse a une propriété "error" égale à "invalid_grant"
    assert.equal(response.body.error, "invalid_grant");
    // Et le corps de la réponse a une propriété "error_description" égale à "grant request is invalid"
    assert.equal(response.body.error_description, "grant request is invalid");
  });

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L76-L92
    // Et que je retire "client_secret" du corps de la requête
    {
      body: { client_secret: undefined },
      error: "invalid_client",
      errorDescription: "client authentication failed",
      scenario: "API token - PKCE sans client_secret",
      status: 401,
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L94-L110
    // Et que je mets "invalid-code_verifier-123456789012345678901234567890" dans la propriété "code_verifier" du corps de la requête
    {
      body: {
        code_verifier: "invalid-code_verifier-123456789012345678901234567890",
      },
      error: "invalid_grant",
      errorDescription: "grant request is invalid",
      scenario: "API token - code_verifier invalide",
      status: 400,
    },
  ]) {
    it(row.scenario, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider(MOCK_SP_QUERY);
      // Et que je paramètre un intercepteur pour l'appel à la redirect_uri du fournisseur de service "par défaut"
      // Et que je clique sur le bouton ProConnect PKCE
      const interaction = await serviceProvider.clickProConnect({
        code_challenge: createHash("sha256")
          .update("code_verifier_1234567890123456789012345678901234567890")
          .digest("base64url"),
        code_challenge_method: "S256",
      });
      // Et que j'entre l'email "test@fia1.fr"
      // Et que je clique sur le bouton de connexion
      const identityProvider =
        await interaction.continueWithEmail("test@fia1.fr");
      // Et que je m'authentifie
      const signedIn = await identityProvider.authenticate();
      // Et que je prépare une requête "token-pkce"
      const tokenPkceBody = {
        ...tokenPkceRequest,
        // Et que je mets le code renvoyé par PC au FS dans la propriété "code" du corps de la requête
        code: signedIn.code,
        ...row.body,
      };
      // Quand je lance la requête
      const response = await serviceProvider.agent
        .post("/api/v2/token")
        .type("form")
        .send(tokenPkceBody);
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

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L112-L144
  it("API token - refresh token", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      ...MOCK_SP_QUERY,
      // Et que je paramètre un intercepteur pour l'appel à la redirect_uri du fournisseur de service "par défaut"
      // Et que le fournisseur de service demande un niveau de sécurité "eidas1" via acr_values
      acr_values: "eidas1",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      acr: "eidas1",
      amr: ["pwd"],
    });
    // Et que je prépare une requête "token"
    const tokenBody = {
      ...tokenRequest,
      // Et que je mets le code renvoyé par PC au FS dans la propriété "code" du corps de la requête
      code: signedIn.code,
    };
    // Et que je lance la requête
    let response = await serviceProvider.agent
      .post("/api/v2/token")
      .type("form")
      .send(tokenBody);
    // Et que je mémorise la propriété "refresh_token" du corps de la réponse
    const refreshToken = response.body.refresh_token;
    assert.ok(refreshToken);
    // Quand je prépare une requête "token-from-refresh-token"
    const tokenFromRefreshTokenBody = {
      ...tokenFromRefreshTokenRequest,
      // Et que je mets la donnée mémorisée "refresh_token" dans la propriété "refresh_token" du corps de la requête
      refresh_token: refreshToken,
    };
    // Et que je lance la requête
    response = await serviceProvider.agent
      .post("/api/v2/token")
      .type("form")
      .send(tokenFromRefreshTokenBody);
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et l'entête de la réponse a une propriété "content-type" contenant "application/json"
    assert.equal(response.type, "application/json");
    // Et l'entête de la réponse n'a pas de propriété "set-cookie"
    assert.equal(response.headers["set-cookie"], undefined);
    // Et le corps de la réponse a 6 propriétés
    assert.equal(Object.keys(response.body).length, 6);
    // Et le corps de la réponse a une propriété "access_token"
    assert.ok("access_token" in response.body);
    // Et le corps de la réponse a une propriété "refresh_token"
    assert.ok("refresh_token" in response.body);
    // Et le corps de la réponse a une propriété "expires_in" égale à 3600
    assert.equal(response.body.expires_in, 3600);
    // Et le corps de la réponse a une propriété "id_token"
    assert.ok("id_token" in response.body);
    // Et le corps de la réponse a une propriété "scope"
    assert.ok("scope" in response.body);
    // Et le corps de la réponse a une propriété "token_type" égale à "Bearer"
    assert.equal(response.body.token_type, "Bearer");
    // Et le corps de la réponse contient le JWT id_token pour le FS
    assert.ok(response.body.id_token.length > 450);
    const [header, payload] = response.body.id_token
      .split(".")
      .slice(0, 2)
      .map((part) => JSON.parse(Buffer.from(part, "base64url").toString()));
    // Et le JWT n'est pas chiffré
    assert.equal(response.body.id_token.split(".").length, 3);
    // Et l'entête du JWS a une propriété "alg" égale à "HS256"
    assert.equal(header.alg, "HS256");
    // Et le payload du JWT a une propriété "sub"
    assert.ok("sub" in payload);
    // Et le payload du JWT a une propriété "acr" égale à "eidas1"
    assert.equal(payload.acr, "eidas1");
    // Et le payload du JWT a une propriété "amr"
    assert.ok("amr" in payload);
    // Et le payload du JWT a une propriété "nonce"
    assert.ok("nonce" in payload);
    // Et le payload du JWT a une propriété "iss" égale à "https://federation-local.proconnect.127.0.0.1.nip.io/api/v2"
    assert.equal(
      payload.iss,
      "https://federation-local.proconnect.127.0.0.1.nip.io/api/v2",
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L146-L155
  it("API token - refresh token invalide", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider(MOCK_SP_QUERY);
    // Et que je prépare une requête "token-from-refresh-token"
    // Quand je lance la requête
    const response = await serviceProvider.agent
      .post("/api/v2/token")
      .type("form")
      .send(tokenFromRefreshTokenRequest);
    // Alors le statut de la réponse est 400
    assert.equal(response.status, 400);
    // Et l'entête de la réponse a une propriété "content-type" contenant "application/json"
    assert.equal(response.type, "application/json");
    // Et l'entête de la réponse n'a pas de propriété "set-cookie"
    assert.equal(response.headers["set-cookie"], undefined);
    // Et le corps de la réponse contient une erreur avec les champs error et error_description
    assert.ok("error" in response.body);
    assert.ok("error_description" in response.body);
    // Et le corps de la réponse a une propriété "error" égale à "invalid_grant"
    assert.equal(response.body.error, "invalid_grant");
    // Et le corps de la réponse a une propriété "error_description" égale à "grant request is invalid"
    assert.equal(response.body.error_description, "grant request is invalid");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-token.feature#L157-L180
  it("API token - refresh token révoqué", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider(MOCK_SP_QUERY);
    // Et que je paramètre un intercepteur pour l'appel à la redirect_uri du fournisseur de service "par défaut"
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et que je prépare une requête "token"
    const tokenBody = {
      ...tokenRequest,
      // Et que je mets le code renvoyé par PC au FS dans la propriété "code" du corps de la requête
      code: signedIn.code,
    };
    // Et que je lance la requête
    let response = await serviceProvider.agent
      .post("/api/v2/token")
      .type("form")
      .send(tokenBody);
    // Et que je mémorise la propriété "refresh_token" du corps de la réponse
    const refreshToken = response.body.refresh_token;
    assert.ok(refreshToken);
    // Et que je prépare une requête "revoke"
    const revokeBody = {
      client_id:
        "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950",
      client_secret:
        "a970fc88b3111fcfdce515c2ee03488d8a349e5379a3ba2aa48c225dcea243a5",
      // Et que je mets la donnée mémorisée "refresh_token" dans la propriété "token" du corps de la requête
      token: refreshToken,
    };
    // Et que je lance la requête
    response = await serviceProvider.agent
      .post("/api/v2/token/revocation")
      .type("form")
      .send(revokeBody);
    // Et que le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Quand je prépare une requête "token-from-refresh-token"
    const tokenFromRefreshTokenBody = {
      ...tokenFromRefreshTokenRequest,
      // Et que je mets la donnée mémorisée "refresh_token" dans la propriété "refresh_token" du corps de la requête
      refresh_token: refreshToken,
    };
    // Et que je lance la requête
    response = await serviceProvider.agent
      .post("/api/v2/token")
      .type("form")
      .send(tokenFromRefreshTokenBody);
    // Alors le statut de la réponse est 400
    assert.equal(response.status, 400);
    // Et l'entête de la réponse a une propriété "content-type" contenant "application/json"
    assert.equal(response.type, "application/json");
    // Et l'entête de la réponse n'a pas de propriété "set-cookie"
    assert.equal(response.headers["set-cookie"], undefined);
    // Et le corps de la réponse contient une erreur avec les champs error et error_description
    assert.ok("error" in response.body);
    assert.ok("error_description" in response.body);
    // Et le corps de la réponse a une propriété "error" égale à "invalid_grant"
    assert.equal(response.body.error, "invalid_grant");
    // Et le corps de la réponse a une propriété "error_description" égale à "grant request is invalid"
    assert.equal(response.body.error_description, "grant request is invalid");
  });
});
