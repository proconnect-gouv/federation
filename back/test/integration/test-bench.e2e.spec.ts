import { errorPageCode, TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("TestingBench", () => {
  it("should sign a seeded account in through the faked identity provider", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();

    const interaction = await bench.visitServiceProvider().clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const { response } = await identityProvider.authenticate();

    assert.equal(
      response.headers.location.replace(/code=[^&]+/, "code=*"),
      "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback?code=*&state=00919d38c2f28fd6aa362042ee987200b8e8fee50a1a04bd34d192e40fe1186b&iss=https%3A%2F%2Fcore-fca-low.docker.dev-franceconnect.fr%2Fapi%2Fv2",
    );
  });

  it("should refuse the deactivated seed account the identity provider returns", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({
        sub: "92ca6417-634a-467a-b65b-c89088d97ec9",
      })
      .start();

    const interaction = await bench.visitServiceProvider().clickProConnect();
    const identityProvider = await interaction.continueWithEmail(
      "user-deactivated@fia1.fr",
    );
    const { response } = await identityProvider.authenticate();

    assert.deepEqual(
      {
        code: errorPageCode(response.text),
        status: response.status,
      },
      { code: "Y500024", status: 400 },
    );
  });
});
