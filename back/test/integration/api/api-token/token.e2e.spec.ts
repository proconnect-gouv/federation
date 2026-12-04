import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import type { Response } from "supertest";

import {
  serviceProviders,
  serviceProvidersClientSecret,
} from "#seed/service-providers";
import { agents, TestingBench } from "#testing";

describe("POST /token", () => {
  const { key, redirect_uris } = serviceProviders.mock_sp1;
  const authorizationCode = {
    client_id: key,
    client_secret: serviceProvidersClientSecret,
    grant_type: "authorization_code",
    redirect_uri: redirect_uris[0],
  };
  const refreshToken = {
    client_id: key,
    client_secret: serviceProvidersClientSecret,
    grant_type: "refresh_token",
    redirect_uri: redirect_uris[0],
  };
  const code_verifier =
    "code_verifier_1234567890123456789012345678901234567890";
  const code_challenge = createHash("sha256")
    .update(code_verifier)
    .digest("base64url");

  const tokens = (response: Response) => {
    const [header, payload] = response.body.id_token
      .split(".", 2)
      .map((part: string) =>
        JSON.parse(Buffer.from(part, "base64url").toString()),
      );
    return {
      body: Object.keys(response.body).sort(),
      contentType: response.headers["content-type"],
      expires_in: response.body.expires_in,
      idToken: {
        acr: payload.acr,
        alg: header.alg,
        claims: Object.keys(payload).sort(),
        iss: payload.iss,
        nonce: payload.nonce,
        parts: response.body.id_token.split(".").length,
      },
      setCookie: response.headers["set-cookie"],
      status: response.status,
      token_type: response.body.token_type,
    };
  };
  const issuedTokens = {
    body: [
      "access_token",
      "expires_in",
      "id_token",
      "refresh_token",
      "scope",
      "token_type",
    ],
    contentType: "application/json; charset=utf-8",
    expires_in: 3600,
    idToken: {
      acr: "eidas1",
      alg: "HS256",
      claims: [
        "acr",
        "amr",
        "at_hash",
        "aud",
        "auth_time",
        "exp",
        "iat",
        "iss",
        "nonce",
        "sub",
      ],
      iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
      nonce: "sp-nonce-of-at-least-32-characters-long",
      parts: 3,
    },
    setCookie: undefined,
    status: 200,
    token_type: "Bearer",
  };

  const error = (response: Response) => ({
    body: response.body,
    contentType: response.headers["content-type"],
    setCookie: response.headers["set-cookie"],
    status: response.status,
  });
  const invalidGrant = {
    body: {
      error: "invalid_grant",
      error_description: "grant request is invalid",
    },
    contentType: "application/json; charset=utf-8",
    setCookie: undefined,
    status: 400,
  };

  const signIn = async (bench: TestingBench) => {
    bench.identityProviders.mock_idp1({ account: agents.jean, acr: "eidas1" });
    const { resume } = await bench.serviceProviders
      .mock_sp1({ acr_values: "eidas1", claims: '{"id_token":{"amr":null}}' })
      .signIn({ email: agents.jean.email });
    return new URL(resume.headers.location).searchParams.get("code");
  };

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L5-L33
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L46-L74
  it("should issue the tokens and an unencrypted HS256 id_token when the service provider sends its authorization code", async () => {
    await using bench = await TestingBench.createTestBench();
    const code = await signIn(bench);

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({ ...authorizationCode, code });

    assert.deepStrictEqual(tokens(response), issuedTokens);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L35-L44
  it("should answer invalid_grant when the service provider sends an unknown authorization code", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({ ...authorizationCode, code: "invalid-code" });

    assert.deepStrictEqual(error(response), invalidGrant);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L76-L92
  it("should answer invalid_client when a PKCE service provider leaves out its client_secret", async () => {
    await using bench = await TestingBench.createTestBench();
    const { resume } = await bench.serviceProviders
      .mock_sp1({ code_challenge, code_challenge_method: "S256" })
      .signIn();

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({
        client_id: key,
        code: new URL(resume.headers.location).searchParams.get("code"),
        code_verifier,
        grant_type: "authorization_code",
        redirect_uri: redirect_uris[0],
      });

    assert.deepStrictEqual(error(response), {
      body: {
        error: "invalid_client",
        error_description: "client authentication failed",
      },
      contentType: "application/json; charset=utf-8",
      setCookie: undefined,
      status: 401,
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L94-L110
  it("should answer invalid_grant when the code_verifier does not match the code_challenge", async () => {
    await using bench = await TestingBench.createTestBench();
    const { resume } = await bench.serviceProviders
      .mock_sp1({ code_challenge, code_challenge_method: "S256" })
      .signIn();

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({
        ...authorizationCode,
        code: new URL(resume.headers.location).searchParams.get("code"),
        code_verifier: "invalid-code_verifier-123456789012345678901234567890",
      });

    assert.deepStrictEqual(error(response), invalidGrant);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L112-L144
  it("should issue new tokens when the service provider sends its refresh_token", async () => {
    await using bench = await TestingBench.createTestBench();
    const code = await signIn(bench);
    const issued = await bench.request
      .post("/token")
      .type("form")
      .send({ ...authorizationCode, code });

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({ ...refreshToken, refresh_token: issued.body.refresh_token });

    assert.deepStrictEqual(tokens(response), issuedTokens);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L146-L155
  it("should answer invalid_grant when the service provider sends an unknown refresh_token", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({ ...refreshToken, refresh_token: "replace-me" });

    assert.deepStrictEqual(error(response), invalidGrant);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-token.feature#L157-L180
  it("should answer invalid_grant when the service provider sends a revoked refresh_token", async () => {
    await using bench = await TestingBench.createTestBench();
    const code = await signIn(bench);
    const issued = await bench.request
      .post("/token")
      .type("form")
      .send({ ...authorizationCode, code });
    await bench.request.post("/token/revocation").type("form").send({
      client_id: key,
      client_secret: serviceProvidersClientSecret,
      token: issued.body.refresh_token,
    });

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({ ...refreshToken, refresh_token: issued.body.refresh_token });

    assert.deepStrictEqual(error(response), invalidGrant);
  });
});
