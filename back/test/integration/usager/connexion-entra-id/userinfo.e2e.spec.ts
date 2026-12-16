import { identityProviders } from "#seed/identity-providers";
import {
  COMMUNE_DE_CLAMART_SIRET,
  MOCK_SP_QUERY,
  Sub,
  TestingBench,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const entraId = {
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
};

describe("GET /api/v2/userinfo", () => {
  for (const row of [
    { acr: "eidas1", acrs: ["c2", "other"], idpAcr: "eidas2" },
    {
      acr: "eidas1",
      acrs: ["c3", "other-value", "something-else"],
      idpAcr: "eidas3",
    },
    { acr: "eidas1", acrs: ["c4", "other"], idpAcr: "eidas1-mfa" },
    { acr: "eidas1", acrs: ["c1", "c4"], idpAcr: "eidas1-mfa" },
    { acr: "eidas2", acrs: ["p1"], idpAcr: "eidas2" },
  ]) {
    it(`le FI Entra ID renvoie acr "${row.acr}" et acrs "${row.acrs.join(" ")}" : le FS reçoit idp_acr "${row.idpAcr}"`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .withIdentityProvider(entraId)
        .start();
      const serviceProvider = bench.visitServiceProvider({
        scope: `${MOCK_SP_QUERY.scope} idp_acr`,
      });
      const interaction = await serviceProvider.clickProConnect();
      const identityProvider =
        await interaction.continueWithEmail("test@entra-id.fr");

      const signedIn = await identityProvider.authenticate({
        acr: row.acr,
        idTokenClaims: { acrs: row.acrs },
      });

      const token = await serviceProvider.token(signedIn.code);
      const userinfo = await serviceProvider.userinfo(token.body.access_token);
      assert.equal(userinfo.body.idp_acr, row.idpAcr);
    });
  }

  it("le FI Entra ID omet du userinfo un claim de l'id_token : le FS reçoit celui de l'id_token sans écraser ceux du userinfo", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProvider(entraId)
      .withIdentityProviderAccount({
        given_name: "Angela",
        siret: COMMUNE_DE_CLAMART_SIRET,
        usual_name: undefined,
      })
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@entra-id.fr");

    const signedIn = await identityProvider.authenticate({
      idTokenClaims: { given_name: "Claire", usual_name: "DUBOIS-ENTRA" },
    });

    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const { sub, ...claims } = userinfo.body;
    assert.ok(Sub.isValid(sub));
    assert.deepEqual(claims, {
      email: "test@entra-id.fr",
      given_name: "Angela",
      usual_name: "DUBOIS-ENTRA",
    });
  });
});
