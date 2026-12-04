import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { patterns, TestingBench } from "#testing";

describe("GET /interaction/:uid", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-idp_hint.feature#L5-L9
  it("should send the agent straight to Identity Provider 1 - eIDAS faible - ES256, without asking their email, when the service provider names it in idp_hint", async () => {
    await using bench = await TestingBench.createTestBench();
    const { clientID, uid, url } = identityProviders.mock_idp1;
    const { key, name } = serviceProviders.mock_sp1;

    const { idpRedirection } = await bench.serviceProviders
      .mock_sp1({ idp_hint: uid })
      .redirectToIdp();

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
          redirect_uri:
            "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/oidc-callback",
          response_type: "code",
          scope:
            "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt",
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
