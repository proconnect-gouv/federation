import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { TestingBench, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/session/end", () => {
  it("l'usager connecté via un FI sans discovery ni endpoint de déconnexion est déconnecté du FS sans passer par le FI", async () => {
    const issuer = "https://fia-sans-discovery.docker.dev-franceconnect.fr";
    const identityProviderWithoutDiscovery = {
      ...identityProviders.mock_idp1,
      attachedEmailDomains: ["sans-discovery.fr"],
      authzURL: `${issuer}/authorize`,
      clientID: "myclientidforfiasansdiscovery",
      discovery: false,
      endSessionURL: "",
      jwksURL: `${issuer}/jwks`,
      name: "fia-sans-discovery",
      title: "Identity Provider sans discovery",
      tokenURL: `${issuer}/token`,
      uid: "fia-sans-discovery",
      url: issuer,
      userInfoURL: `${issuer}/userinfo`,
      userinfo_signed_response_alg: "",
    };
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProvider(identityProviderWithoutDiscovery)
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider = await interaction.continueWithEmail(
      "test@sans-discovery.fr",
    );
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);

    const { response } = await serviceProvider.logout(token.body.id_token, {
      atIdentityProvider: false,
    });

    assert.equal(
      spCallback(response.headers.location).redirectUri,
      serviceProviders.mock_sp1.post_logout_redirect_uris[0],
    );
    assert.equal(bench.lastEvent("FC_REQUESTED_LOGOUT_FROM_IDP"), undefined);
  });
});
