import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { identityProviders } from "#seed/identity-providers";
import {
  serviceProviders,
  serviceProvidersClientSecret,
} from "#seed/service-providers";
import { agents, patterns, TestingBench } from "#testing";

describe("GET /userinfo", () => {
  const { key, redirect_uris } = serviceProviders.mock_sp1;

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-idp_hint.feature#L5-L11
  it("should give the service provider the identity of the agent once signed in with the identity provider it named in idp_hint", async () => {
    await using bench = await TestingBench.createTestBench();
    bench.identityProviders.mock_idp1({ account: agents.jean });
    const { interaction, resume } = await bench.serviceProviders
      .mock_sp1({
        idp_hint: identityProviders.mock_idp1.uid,
        scope: "openid email given_name usual_name idp_id",
      })
      .signIn();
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

    const response = await bench.request
      .get("/userinfo")
      .set("Authorization", `Bearer ${token.body.access_token}`);

    const { sub, ...identity } = response.body;
    assert.deepStrictEqual(
      {
        contentType: response.headers["content-type"],
        interactionStatus: interaction.status,
        identity,
        status: response.status,
      },
      {
        contentType: "application/json; charset=utf-8",
        interactionStatus: 302,
        identity: {
          email: agents.jean.email,
          given_name: agents.jean.given_name,
          idp_id: identityProviders.mock_idp1.uid,
          usual_name: agents.jean.usual_name,
        },
        status: 200,
      },
    );
    assert.match(sub, patterns.uuid);
  });
});
