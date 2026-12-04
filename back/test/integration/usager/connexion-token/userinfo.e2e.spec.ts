import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  serviceProviders,
  serviceProvidersClientSecret,
} from "#seed/service-providers";
import { TestingBench } from "#testing";

describe("GET /userinfo", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-token.feature#L5-L14
  it("should challenge the service provider when its access token was revoked", async () => {
    await using bench = await TestingBench.createTestBench();
    const { key, redirect_uris } = serviceProviders.mock_sp1;
    const { resume } = await bench.serviceProviders.mock_sp1().signIn();
    const token = await bench.request
      .post("/token")
      .type("form")
      .send({
        client_id: key,
        client_secret: serviceProvidersClientSecret,
        code: new URL(resume.headers.location).searchParams.get("code"),
        grant_type: "authorization_code",
        redirect_uri: redirect_uris[0],
      });
    await bench.request.post("/token/revocation").type("form").send({
      client_id: key,
      client_secret: serviceProvidersClientSecret,
      token: token.body.access_token,
    });

    const response = await bench.request
      .get("/userinfo")
      .set("Authorization", `Bearer ${token.body.access_token}`);

    assert.deepStrictEqual(
      {
        status: response.status,
        wwwAuthenticate: response.headers["www-authenticate"],
      },
      {
        status: 401,
        wwwAuthenticate:
          'Bearer realm="https://core-fca-low.docker.dev-franceconnect.fr/api/v2", error="invalid_token", error_description="invalid token provided"',
      },
    );
  });
});
