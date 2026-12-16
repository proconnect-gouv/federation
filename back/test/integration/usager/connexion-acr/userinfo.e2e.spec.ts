import { MOCK_SP_QUERY, TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  it("le FI par défaut ne renvoie aucun niveau de sécurité : le FS reçoit idp_acr eidas1", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider({
      scope: `${MOCK_SP_QUERY.scope} idp_acr`,
    });
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider = await interaction.continueWithEmail(
      "test@moncomptepro.fr",
    );

    const signedIn = await identityProvider.authenticate();

    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(userinfo.body.idp_acr, "eidas1");
  });
});
