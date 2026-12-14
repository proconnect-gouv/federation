import { COMMUNE_DE_CLAMART_SIRET, TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/userinfo", () => {
  it("API userinfo - Cas nominal en POST", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({
        given_name: "John",
        siret: COMMUNE_DE_CLAMART_SIRET,
        usual_name: "Doe",
      })
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await bench.agent
      .post("/api/v2/userinfo")
      .set("Authorization", `Bearer ${token.body.access_token}`);
    assert.equal(userinfo.status, 200);
    const { sub, ...claims } = userinfo.body;
    assert.match(
      sub,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    assert.deepEqual(claims, {
      email: "test@fia1.fr",
      given_name: "John",
      usual_name: "Doe",
    });
  });
});
