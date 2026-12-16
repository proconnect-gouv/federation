import {
  type Actor,
  jwtHeader,
  MOCK_SP_QUERY,
  Scenario,
  tokenFromRefreshTokenRequest,
  tokenPkceRequest,
  tokenRequest,
} from "#testing";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

const JSON_WITHOUT_COOKIE = {
  "content-type": "application/json; charset=utf-8",
  "set-cookie": null,
};

const signedIdToken = (I: Actor) =>
  it("signe l'id_token en HS256 sans le chiffrer", () => {
    const { id_token } = I.response.body;
    assert.deepEqual(
      { alg: jwtHeader(id_token).alg, parts: id_token.split(".").length },
      { alg: "HS256", parts: 3 },
    );
  });

const TOKEN_KEYS = [
  "access_token",
  "expires_in",
  "id_token",
  "refresh_token",
  "scope",
  "token_type",
];

function signInUpToTheCode(I: Actor, query: Record<string, string> = {}) {
  I.amOnServiceProvider({ acr_values: "eidas1", ...query });
  I.clickProConnect();
  I.follow("/api/v2/interaction/<uid>");
  I.continueWithEmail("test@fia1.fr");
  I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
  I.authenticateAtIdentityProvider({ acr: "eidas1", amr: ["pwd"] });
  I.follow("/api/v2/interaction/<uid>/verify");
  I.follow("/api/v2/authorize/<uid>");
  I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
    code: "<code>",
  });
}

describe("POST /api/v2/token", () => {
  Scenario(
    "échange un code d'autorisation contre les jetons du FS",
    ({ I }) => {
      signInUpToTheCode(I);
      I.fetch("/api/v2/token", {
        method: "POST",
        body: new URLSearchParams({ ...tokenRequest, code: "<code>" }),
      });
      I.seeResponse({
        status: 200,
        headers: JSON_WITHOUT_COOKIE,
        body: { expires_in: 3600, token_type: "Bearer" },
      });
      I.seeIdTokenContains({
        acr: "eidas1",
        amr: ["pwd"],
        iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
        nonce: MOCK_SP_QUERY.nonce,
        sub: "<sub>",
      });
      signedIdToken(I);
      it("renvoie ces seules propriétés", () => {
        assert.deepEqual(Object.keys(I.response.body).sort(), TOKEN_KEYS);
      });
    },
  );

  Scenario("refuse un code inconnu", ({ I }) => {
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams({ ...tokenRequest, code: "invalid-code" }),
    });
    I.seeResponse({
      status: 400,
      headers: JSON_WITHOUT_COOKIE,
      body: {
        error: "invalid_grant",
        error_description: "grant request is invalid",
      },
    });
  });

  const PKCE = {
    code_challenge: createHash("sha256")
      .update(tokenPkceRequest.code_verifier)
      .digest("base64url"),
    code_challenge_method: "S256",
  };

  Scenario("refuse un échange PKCE sans client_secret", ({ I }) => {
    signInUpToTheCode(I, PKCE);
    const { client_secret: _, ...withoutSecret } = tokenPkceRequest;
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams({ ...withoutSecret, code: "<code>" }),
    });
    I.seeResponse({
      status: 401,
      headers: JSON_WITHOUT_COOKIE,
      body: {
        error: "invalid_client",
        error_description: "client authentication failed",
      },
    });
  });

  Scenario("refuse un échange PKCE avec un autre code_verifier", ({ I }) => {
    signInUpToTheCode(I, PKCE);
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams({
        ...tokenPkceRequest,
        code: "<code>",
        code_verifier: "invalid-code_verifier-123456789012345678901234567890",
      }),
    });
    I.seeResponse({
      status: 400,
      headers: JSON_WITHOUT_COOKIE,
      body: {
        error: "invalid_grant",
        error_description: "grant request is invalid",
      },
    });
  });

  Scenario("échange un refresh_token contre de nouveaux jetons", ({ I }) => {
    signInUpToTheCode(I);
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams({ ...tokenRequest, code: "<code>" }),
    });
    I.seeResponse({ status: 200, body: { refresh_token: "<refresh_token>" } });
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams({
        ...tokenFromRefreshTokenRequest,
        refresh_token: "<refresh_token>",
      }),
    });
    I.seeResponse({
      status: 200,
      headers: JSON_WITHOUT_COOKIE,
      body: { expires_in: 3600, token_type: "Bearer" },
    });
    I.seeIdTokenContains({
      acr: "eidas1",
      amr: ["pwd"],
      iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
      nonce: MOCK_SP_QUERY.nonce,
      sub: "<sub>",
    });
    signedIdToken(I);
    it("renvoie ces seules propriétés", () => {
      assert.deepEqual(Object.keys(I.response.body).sort(), TOKEN_KEYS);
    });
  });

  Scenario("refuse un refresh_token inconnu", ({ I }) => {
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams(tokenFromRefreshTokenRequest),
    });
    I.seeResponse({
      status: 400,
      headers: JSON_WITHOUT_COOKIE,
      body: {
        error: "invalid_grant",
        error_description: "grant request is invalid",
      },
    });
  });

  Scenario("refuse un refresh_token révoqué", ({ I }) => {
    signInUpToTheCode(I);
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams({ ...tokenRequest, code: "<code>" }),
    });
    I.seeResponse({ status: 200, body: { refresh_token: "<refresh_token>" } });
    I.fetch("/api/v2/token/revocation", {
      method: "POST",
      body: new URLSearchParams({
        client_id: tokenRequest.client_id,
        client_secret: tokenRequest.client_secret,
        token: "<refresh_token>",
      }),
    });
    I.seeResponse({ status: 200 });
    I.fetch("/api/v2/token", {
      method: "POST",
      body: new URLSearchParams({
        ...tokenFromRefreshTokenRequest,
        refresh_token: "<refresh_token>",
      }),
    });
    I.seeResponse({
      status: 400,
      headers: JSON_WITHOUT_COOKIE,
      body: {
        error: "invalid_grant",
        error_description: "grant request is invalid",
      },
    });
  });
});
