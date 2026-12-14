import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  jwtPayload,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-prompt.feature#L4-L16
  it("Prompt=none pour un utilisateur déjà connecté", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et que je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et que je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // Et que je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que je rentre "none" dans le champ prompt
        prompt: "none",
      },
      { serviceProvider: "mock_sp2" },
    );
    // Quand je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(interaction2.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    assert.equal(
      callbackParams(interaction2.response.headers.location).get("error"),
      null,
    );
    // Et je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(
      callbackParams(interaction2.response.headers.location).get("code"),
    );
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-prompt.feature#L18-L24
  it("Prompt=none pour un utilisateur non connecté", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider({
      // Et que je rentre "none" dans le champ prompt
      prompt: "none",
    });
    // Et que je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
    // Alors je suis redirigé vers la page erreur du fournisseur de service
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    assert.ok(spCallback(response.headers.location).params.has("error"));
    // Et le titre de l'erreur fournisseur de service est "login_required"
    assert.equal(
      callbackParams(response.headers.location).get("error"),
      "login_required",
    );
    // Et la description de l'erreur fournisseur de service est "End-User%20authentication%20is%20required"
    assert.equal(
      callbackParams(response.headers.location).get("error_description"),
      "End-User authentication is required",
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-prompt.feature#L26-L32
  it("Prompt non supporté", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider({
      // Et que je rentre "select_account" dans le champ prompt
      prompt: "select_account",
    });
    // Et que je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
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
    // Et la description de l'erreur fournisseur de service est "unsupported%20prompt%20value%20requested"
    assert.equal(
      callbackParams(response.headers.location).get("error_description"),
      "unsupported prompt value requested",
    );
  });

  it("Sans prompt, le fournisseur de service reçoit l'auth_time de l'authentification", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);
    assert.deepEqual(
      {
        authTimeType: typeof jwtPayload(token.body.id_token).auth_time,
        status: token.status,
      },
      { authTimeType: "number", status: 200 },
    );
  });
});

describe("POST /api/v2/authorize", () => {
  it("Sans prompt, le fournisseur de service reçoit l'auth_time de l'authentification", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.submitProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);
    assert.deepEqual(
      {
        authTimeType: typeof jwtPayload(token.body.id_token).auth_time,
        status: token.status,
      },
      { authTimeType: "number", status: 200 },
    );
  });
});
