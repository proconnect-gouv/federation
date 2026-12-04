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

  for (const { email, identityProvider } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L15
    { email: "iknowthisemail@fia1.fr", identityProvider: "mock_idp1" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L16
    { email: "iknowthisemail@FIA1.fr", identityProvider: "mock_idp1" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L17
    { email: "iknowthisemail@fia2.fr", identityProvider: "mock_idp2" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L22
    { email: "albus.dumbledore@example.com", identityProvider: "mock_pci" },
  ] as const) {
    it(`should give the service provider the identity of the agent ${email} once signed in with ${identityProviders[identityProvider].name}`, async () => {
      await using bench = await TestingBench.createTestBench();
      const account = { ...agents.jean, email, sub: email, uid: email };
      bench.identityProviders[identityProvider]({ account });
      const { resume } = await bench.serviceProviders
        .mock_sp1()
        .signIn({ email });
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
          identity,
          status: response.status,
        },
        {
          contentType: "application/json; charset=utf-8",
          identity: {
            email: account.email,
            given_name: account.given_name,
            usual_name: account.usual_name,
          },
          status: 200,
        },
      );
      assert.match(sub, patterns.uuid);
    });
  }
});
