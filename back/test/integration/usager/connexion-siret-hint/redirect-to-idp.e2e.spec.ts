import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { patterns, TestingBench } from "#testing";

describe("POST /redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-siret-hint.feature#L4-L11
  it(`should hand the siret_hint 21340126800130 of the service provider to ${identityProviders.mock_idp1.title} when the agent types test@fia1.fr`, async () => {
    await using bench = await TestingBench.createTestBench();
    const { clientID, url } = identityProviders.mock_idp1;
    const { key, name } = serviceProviders.mock_sp1;

    const { idpRedirection } = await bench.serviceProviders
      .mock_sp1({ siret_hint: "21340126800130" })
      .redirectToIdp({ email: "test@fia1.fr" });

    const {
      query: { nonce, state, ...query },
      ...redirection
    } = idpRedirection;
    assert.deepStrictEqual(
      { ...redirection, query },
      {
        callback: new URL("authorize", url).href,
        contentType: "text/plain; charset=utf-8",
        fragment: {},
        query: {
          acr_values: "eidas1",
          claims: '{"id_token":{"amr":null,"acr":null}}',
          client_id: clientID,
          login_hint: "test@fia1.fr",
          redirect_uri:
            "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/oidc-callback",
          remember_me: "false",
          response_type: "code",
          scope:
            "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt",
          siret_hint: "21340126800130",
          sp_id: key,
          sp_name: name,
        },
        status: 302,
      },
    );
    assert.match(nonce, patterns.randomToken);
    assert.match(state, patterns.randomToken);
  });
});
