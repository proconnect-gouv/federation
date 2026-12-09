import { TestingBench, tokenRequest } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-token.feature#L4-L14
  it("Token non valide après révocation", async () => {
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
    // Quand je révoque le token ProConnect
    const token = await serviceProvider.token(signedIn.code);
    const revocation = await bench.agent
      .post("/api/v2/token/revocation")
      .type("form")
      .send({
        client_id: tokenRequest.client_id,
        client_secret: tokenRequest.client_secret,
        token: token.body.access_token,
      });
    // Et le token ProConnect est révoqué
    assert.equal(revocation.status, 200);
    // Et je redemande les informations de l'usager
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    // Alors je vois l'erreur "WWWAuthenticateChallengeError"
    assert.equal(userinfo.status, 401);
    assert.match(userinfo.headers["www-authenticate"], /^Bearer /);
  });
});
