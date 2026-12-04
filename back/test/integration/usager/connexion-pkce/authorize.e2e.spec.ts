import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TestingBench } from "#testing";

describe("GET /authorize", () => {
  for (const { expected, given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-pkce.feature#L12-L18
    {
      expected: {
        location:
          "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback?error=invalid_request&error_description=plain+code_challenge_method+fallback+disabled%2C+code_challenge_method+must+be+provided&state=sp-state-of-at-least-32-characters-long&iss=https%3A%2F%2Fcore-fca-low.docker.dev-franceconnect.fr%2Fapi%2Fv2",
        status: 303,
      },
      given: { code_challenge_method: undefined },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-pkce.feature#L20-L26
    {
      expected: {
        location:
          "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback?error=invalid_request&error_description=not+supported+value+of+code_challenge_method&state=sp-state-of-at-least-32-characters-long&iss=https%3A%2F%2Fcore-fca-low.docker.dev-franceconnect.fr%2Fapi%2Fv2",
        status: 303,
      },
      given: { code_challenge_method: "plain" },
    },
  ]) {
    it(`should redirect invalid_request to the service provider when its code_challenge comes with code_challenge_method ${given.code_challenge_method ?? "missing"}`, async () => {
      await using bench = await TestingBench.createTestBench();

      const { response } = await bench.serviceProviders
        .mock_sp1({
          code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
          code_challenge_method: given.code_challenge_method,
        })
        .authorize();

      assert.deepStrictEqual(
        { location: response.headers.location, status: response.status },
        expected,
      );
    });
  }
});
