import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { agents, TestingBench } from "#testing";

describe("GET /authorize/:id", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L19-L31
  // implémentation actuelle : si acr_values est transmis en parallèle d'un claim acr essential,
  // alors les valeurs fournies dans acr_values sont considérées comme « essential » également
  it("should restart the interaction when acr_values eidas3 stays unsatisfied next to an essential acr claim eidas2", async () => {
    await using bench = await TestingBench.createTestBench();
    bench.identityProviders.mock_idp1({ account: agents.jean, acr: "eidas2" });

    const { resume } = await bench.serviceProviders
      .mock_sp2({
        acr_values: "eidas3",
        claims: '{"id_token":{"acr":{"essential":true,"value":"eidas2"}}}',
      })
      .signIn();

    // le niveau eidas3, considéré comme essential, n'est pas satisfait
    // une nouvelle authentification est demandée
    assert.deepStrictEqual(
      {
        location: resume.headers.location.replace(/[^/]+$/, ":uid"),
        status: resume.status,
      },
      { location: "/api/v2/interaction/:uid", status: 303 },
    );
  });

  for (const { expected, given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L33-L46
    {
      expected: {
        location:
          "https://fsa2-low.docker.dev-franceconnect.fr/oidc-callback?error=access_denied&error_description=requested+ACRs+could+not+be+satisfied&state=sp-state-of-at-least-32-characters-long&iss=https%3A%2F%2Fcore-fca-low.docker.dev-franceconnect.fr%2Fapi%2Fv2",
        status: 303,
      },
      given: { acr: "eidas1", idpAcr: "eidas2" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L33-L47
    {
      expected: {
        location:
          "https://fsa2-low.docker.dev-franceconnect.fr/oidc-callback?error=access_denied&error_description=requested+ACRs+could+not+be+satisfied&state=sp-state-of-at-least-32-characters-long&iss=https%3A%2F%2Fcore-fca-low.docker.dev-franceconnect.fr%2Fapi%2Fv2",
        status: 303,
      },
      given: { acr: "eidas2", idpAcr: "eidas1" },
    },
  ]) {
    it(`should redirect to the service provider with access_denied when it requires acr ${given.acr} and the identity provider grants ${given.idpAcr}`, async () => {
      await using bench = await TestingBench.createTestBench();
      bench.identityProviders.mock_idp1({
        account: agents.jean,
        acr: given.idpAcr,
      });

      const { resume } = await bench.serviceProviders
        .mock_sp2({
          claims: `{"id_token":{"acr":{"essential":true,"value":"${given.acr}"}}}`,
        })
        .signIn();

      assert.deepStrictEqual(
        { location: resume.headers.location, status: resume.status },
        expected,
      );
    });
  }
});
