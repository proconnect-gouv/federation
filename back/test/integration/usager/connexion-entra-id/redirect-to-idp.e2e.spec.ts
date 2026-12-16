import { identityProviders } from "#seed/identity-providers";
import { TestingBench, idpAuthorization } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  it("l'usager d'un FI Entra ID y est redirigé avec les scopes Entra ID et sans claims", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProvider({
        ...identityProviders.mock_idp1,
        attachedEmailDomains: ["entra-id.fr"],
        clientID: "myclientidforentraid",
        discoveryUrl:
          "https://entra-id.docker.dev-franceconnect.fr/.well-known/openid-configuration",
        isEntraID: true,
        name: "entra-id",
        title: "Microsoft Entra ID",
        uid: "entra-id",
        url: "https://entra-id.docker.dev-franceconnect.fr",
      })
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();

    const { response } =
      await interaction.continueWithEmail("test@entra-id.fr");

    const idpRequest = idpAuthorization(response.headers.location);
    assert.deepEqual(
      {
        claims: idpRequest.claims,
        origin: idpRequest.origin,
        scope: idpRequest.scope,
      },
      {
        claims: null,
        origin: "https://entra-id.docker.dev-franceconnect.fr",
        scope: "openid email profile",
      },
    );
  });
});
