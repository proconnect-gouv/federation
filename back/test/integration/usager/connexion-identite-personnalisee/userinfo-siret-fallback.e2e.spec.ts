import { MOCK_SP_QUERY, TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  it("Connexion d'un usager - siret non fourni avec siret par défaut", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({})
      .start();
    const serviceProvider = bench.visitServiceProvider({
      scope: `${MOCK_SP_QUERY.scope} siret`,
    });
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(userinfo.status, 200);
    assert.equal(userinfo.body.siret, "81801912700021");
  });
});
