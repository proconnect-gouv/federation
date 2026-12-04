import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { patterns, TestingBench } from "#testing";

describe("POST /redirect-to-idp", () => {
  const { key, name } = serviceProviders.mock_sp1;

  for (const { email, identityProvider } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L15
    { email: "iknowthisemail@fia1.fr", identityProvider: "mock_idp1" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L16
    { email: "iknowthisemail@FIA1.fr", identityProvider: "mock_idp1" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L17
    { email: "iknowthisemail@fia2.fr", identityProvider: "mock_idp2" },
  ] as const) {
    const { clientID, title, url } = identityProviders[identityProvider];

    it(`should send the agent typing ${email} to ${title}, the identity provider of their email domain`, async () => {
      await using bench = await TestingBench.createTestBench();

      const { idpRedirection } = await bench.serviceProviders
        .mock_sp1()
        .redirectToIdp({ email });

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
            login_hint: email,
            redirect_uri:
              "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/oidc-callback",
            remember_me: "false",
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
  }

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-usager.feature#L4-L22
  it("should send the agent typing albus.dumbledore@example.com, a domain no identity provider claims, to ProConnect Identité", async () => {
    await using bench = await TestingBench.createTestBench();
    const { clientID, url } = identityProviders.mock_pci;

    const { idpRedirection } = await bench.serviceProviders
      .mock_sp1()
      .redirectToIdp({ email: "albus.dumbledore@example.com" });

    const {
      query: { nonce, state, ...query },
      ...redirection
    } = idpRedirection;
    assert.deepStrictEqual(
      { ...redirection, query },
      {
        callback: `${url}/authorize`,
        contentType: "text/plain; charset=utf-8",
        fragment: {},
        query: {
          claims: '{"id_token":{"amr":null,"acr":null}}',
          client_id: clientID,
          login_hint: "albus.dumbledore@example.com",
          redirect_uri:
            "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/oidc-callback",
          remember_me: "false",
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
