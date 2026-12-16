import { TestingBench, cookieValue } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/8b065587047e1d6527504bcf5eb8345da9db2c26/quality/cypress/integration/usager/connexion-session.feature#L45-L52
  it("Session avec SSO activé - Session non détachée avant le retour au FS", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // Et le cookie "pc_session_id" est présent
    assert.ok(cookieValue(bench.agent, "pc_session_id"));
  });

  it("should log SP_REQUESTED_FC_TOKEN while the session is in Redis", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();

    await serviceProvider.token(signedIn.code);

    assert.ok(bench.lastEvent("SP_REQUESTED_FC_TOKEN"));
  });

  it("should still answer token and userinfo without logging their events once the session left Redis", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const sessionKeys = await bench.redis.keys("FCA-LOW-SESS:*");
    await bench.redis.del(...sessionKeys);

    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);

    assert.deepEqual(
      {
        token: token.status,
        tokenEvent: bench.lastEvent("SP_REQUESTED_FC_TOKEN"),
        userinfo: userinfo.status,
        userinfoEvent: bench.lastEvent("SP_REQUESTED_FC_USERINFO"),
      },
      {
        token: 200,
        tokenEvent: undefined,
        userinfo: 200,
        userinfoEvent: undefined,
      },
    );
  });
});
