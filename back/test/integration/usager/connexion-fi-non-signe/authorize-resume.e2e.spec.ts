import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { agents, patterns, redirection, TestingBench } from "#testing";

describe("GET /authorize/:id", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-fi-non-signé.feature#L3-L9
  it(`should send the agent test@fia2.fr back to the service provider once signed in with ${identityProviders.mock_idp2.name}, whose userinfo is not signed`, async () => {
    await using bench = await TestingBench.createTestBench();
    bench.identityProviders.mock_idp2({
      account: {
        ...agents.jean,
        email: "test@fia2.fr",
        sub: "test@fia2.fr",
        uid: "test@fia2.fr",
      },
    });

    const { resume } = await bench.serviceProviders
      .mock_sp1()
      .signIn({ email: "test@fia2.fr" });

    const {
      query: { code, ...query },
      ...spRedirection
    } = redirection(resume);
    assert.deepStrictEqual(
      { ...spRedirection, query },
      {
        callback: serviceProviders.mock_sp1.redirect_uris[0],
        contentType: "text/html; charset=utf-8",
        fragment: {},
        query: {
          iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
          state: "sp-state-of-at-least-32-characters-long",
        },
        status: 303,
      },
    );
    assert.match(code, patterns.randomToken);
  });
});
