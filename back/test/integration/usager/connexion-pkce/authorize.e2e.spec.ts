import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  spCallback,
  tokenPkceRequest,
} from "#testing";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-pkce.feature#L12-L18
  it("Authentification avec PKCE sans code_challenge_method", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service ne fournit pas le paramètre code_challenge_method
      code_challenge_method: undefined,
    });
    // Et que je clique sur le bouton ProConnect PKCE
    const { response } = await serviceProvider.clickProConnect({
      code_challenge: createHash("sha256")
        .update(tokenPkceRequest.code_verifier)
        .digest("base64url"),
    });
    // Alors je suis redirigé vers la page erreur du fournisseur de service
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    assert.ok(spCallback(response.headers.location).params.has("error"));
    // Et le titre de l'erreur fournisseur de service est "invalid_request"
    assert.equal(
      callbackParams(response.headers.location).get("error"),
      "invalid_request",
    );
    // Et la description de l'erreur fournisseur de service est "plain%20code_challenge_method%20fallback%20disabled%2C%20code_challenge_method%20must%20be%20provided"
    assert.equal(
      callbackParams(response.headers.location).get("error_description"),
      "plain code_challenge_method fallback disabled, code_challenge_method must be provided",
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-pkce.feature#L20-L26
  it("Authentification avec PKCE avec code_challenge_method plain", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service utilise le paramètre code_challenge_method "plain"
      code_challenge_method: "plain",
    });
    // Et que je clique sur le bouton ProConnect PKCE
    const { response } = await serviceProvider.clickProConnect({
      code_challenge: createHash("sha256")
        .update(tokenPkceRequest.code_verifier)
        .digest("base64url"),
    });
    // Alors je suis redirigé vers la page erreur du fournisseur de service
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    assert.ok(spCallback(response.headers.location).params.has("error"));
    // Et le titre de l'erreur fournisseur de service est "invalid_request"
    assert.equal(
      callbackParams(response.headers.location).get("error"),
      "invalid_request",
    );
    // Et la description de l'erreur fournisseur de service est "not%20supported%20value%20of%20code_challenge_method"
    assert.equal(
      callbackParams(response.headers.location).get("error_description"),
      "not supported value of code_challenge_method",
    );
  });
});
