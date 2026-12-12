import { TestingBench, tokenPkceRequest } from "#testing";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-pkce.feature#L4-L10
  it("Authentification nominale avec PKCE", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect PKCE
    const interaction = await serviceProvider.clickProConnect({
      code_challenge: createHash("sha256")
        .update(tokenPkceRequest.code_verifier)
        .digest("base64url"),
      code_challenge_method: "S256",
    });
    // Et que j'entre l'email "test@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Alors je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code, {
      code_verifier: tokenPkceRequest.code_verifier,
    });
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
  });
});
