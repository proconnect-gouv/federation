import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { serviceProviders } from "#seed/service-providers";
import { interactionUid, redirection, TestingBench } from "#testing";

describe("GET /authorize/:id", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-idp_hint.feature#L43-L49
  it("should send the service provider back the idp_hint_not_found error when its idp_hint names no identity provider", async () => {
    await using bench = await TestingBench.createTestBench();
    const { response: authorize, session } = await bench.serviceProviders
      .mock_sp1({ idp_hint: "not-an-idp-id" })
      .authorize();
    const uid = interactionUid(authorize);
    await session.agent.get(`/interaction/${uid}`);

    const response = await session.agent.get(`/authorize/${uid}`);

    assert.deepStrictEqual(redirection(response), {
      callback: serviceProviders.mock_sp1.redirect_uris[0],
      contentType: "text/html; charset=utf-8",
      fragment: {},
      query: {
        error: "idp_hint_not_found",
        error_description: "provided idp_hint could not be found",
        iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
        state: "sp-state-of-at-least-32-characters-long",
      },
      status: 303,
    });
  });
});
