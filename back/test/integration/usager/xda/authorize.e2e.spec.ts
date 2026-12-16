import { serviceProviders } from "#seed/service-providers";
import { TestingBench, callbackParams, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  it("Prompt=none après une authentification cross-device renvoie login_required au fournisseur de service", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("xda@fi-rie.fr");
    const signedIn = await identityProvider.approveFromRieComputer(
      "xda@fi-rie.fr",
      bench.visitServiceProvider({}, { agent: bench.newAgent() }),
    );
    const token = await serviceProvider.token(signedIn.code);
    assert.equal(token.status, 200);

    const { response } = await bench
      .visitServiceProvider({ prompt: "none" }, { serviceProvider: "mock_sp2" })
      .clickProConnect();

    assert.equal(response.status, 303);
    assert.deepEqual(
      {
        error: callbackParams(response.headers.location).get("error"),
        redirectUri: spCallback(response.headers.location).redirectUri,
      },
      {
        error: "login_required",
        redirectUri: serviceProviders.mock_sp2.redirect_uris[0],
      },
    );
  });
});
