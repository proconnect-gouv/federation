import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

import {
  serviceProviders,
  serviceProvidersClientSecret,
} from "#seed/service-providers";
import { TestingBench } from "#testing";

describe("POST /token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-pkce.feature#L4-L10
  it("should issue the tokens when the service provider sends the code_verifier of its S256 code_challenge", async () => {
    await using bench = await TestingBench.createTestBench();
    const { key, redirect_uris } = serviceProviders.mock_sp1;
    const code_verifier =
      "code_verifier_1234567890123456789012345678901234567890";
    const { resume } = await bench.serviceProviders
      .mock_sp1({
        code_challenge: createHash("sha256")
          .update(code_verifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      })
      .signIn();

    const response = await bench.request
      .post("/token")
      .type("form")
      .send({
        client_id: key,
        client_secret: serviceProvidersClientSecret,
        code: new URL(resume.headers.location).searchParams.get("code"),
        code_verifier,
        grant_type: "authorization_code",
        redirect_uri: redirect_uris[0],
      });

    assert.deepStrictEqual(
      { body: Object.keys(response.body).sort(), status: response.status },
      {
        body: [
          "access_token",
          "expires_in",
          "id_token",
          "refresh_token",
          "scope",
          "token_type",
        ],
        status: 200,
      },
    );
  });
});
