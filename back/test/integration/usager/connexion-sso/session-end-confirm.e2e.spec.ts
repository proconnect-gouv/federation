import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  idpEndSession,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/session/end/confirm", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L26-L46
  it("Déconnexion d'un FS seulement et SSO terminé", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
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
      {},
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(interaction2.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    // Et que je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(
      callbackParams(interaction2.response.headers.location).get("code"),
    );
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
    // Et que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider3 = bench.visitServiceProvider();
    // Et que je suis connecté au fournisseur de service
    // Quand je clique sur le bouton de déconnexion
    const page = await serviceProvider.logout(token.body.id_token);
    assert.deepEqual(idpEndSession(page.endSession.headers.location), {
      endpoint: "https://fia1-low.docker.dev-franceconnect.fr/session/end",
      idTokenHintIssuer: "https://fia1-low.docker.dev-franceconnect.fr",
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
    // Alors je suis déconnecté du fournisseur de service
    assert.equal(
      spCallback(page.response.headers.location).redirectUri,
      serviceProviders.mock_sp1.post_logout_redirect_uris[0],
    );
    const serviceProvider4 = bench.visitServiceProvider();
    // Et je clique sur le bouton ProConnect
    const { response } = await serviceProvider4.clickProConnect();
    // Et je suis redirigé vers la page interaction
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
    // Et je navigue sur la page fournisseur de service "second FS"
    // Et je suis connecté au fournisseur de service
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L50-L75
  it("Déconnexion de plusieurs FS", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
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
    // Et que je navigue sur la page fournisseur de service "troisième FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service requiert l'accès aux informations du scope "obligatoires"
        scope: "openid uid given_name usual_name email",
      },
      { serviceProvider: "FSA3-LOW" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que je suis redirigé vers la page fournisseur de service "troisième FS"
    assert.equal(
      spCallback(interaction2.response.headers.location).redirectUri,
      serviceProviders["FSA3-LOW"].redirect_uris[0],
    );
    // Et que je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(
      callbackParams(interaction2.response.headers.location).get("code"),
    );
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
    // Et que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider3 = bench.visitServiceProvider();
    // Et que je suis connecté au fournisseur de service
    // Et que je clique sur le bouton de déconnexion
    const page = await serviceProvider.logout(token.body.id_token);
    assert.deepEqual(idpEndSession(page.endSession.headers.location), {
      endpoint: "https://fia1-low.docker.dev-franceconnect.fr/session/end",
      idTokenHintIssuer: "https://fia1-low.docker.dev-franceconnect.fr",
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
    // Et que je suis déconnecté du fournisseur de service
    assert.equal(
      spCallback(page.response.headers.location).redirectUri,
      serviceProviders.mock_sp1.post_logout_redirect_uris[0],
    );
    // Et que je navigue sur la page fournisseur de service "troisième FS"
    const serviceProvider4 = bench.visitServiceProvider(
      {},
      { serviceProvider: "FSA3-LOW" },
    );
    // Et que je suis connecté au fournisseur de service
    // Quand je clique sur le bouton de déconnexion
    const page2 = await serviceProvider2.logout(token2.body.id_token, {
      atIdentityProvider: false,
    });
    // Alors je suis déconnecté du fournisseur de service
    assert.equal(
      spCallback(page2.response.headers.location).redirectUri,
      serviceProviders["FSA3-LOW"].post_logout_redirect_uris[0],
    );
    const serviceProvider5 = bench.visitServiceProvider(
      {
        // Alors le fournisseur de service requiert l'accès aux informations du scope "obligatoires"
        scope: "openid uid given_name usual_name email",
        // Et le fournisseur de service ne requiert pas le claim "amr"
        claims: { id_token: { amr: undefined } },
      },
      { serviceProvider: "FSA3-LOW" },
    );
    // Et je clique sur le bouton ProConnect
    const { response } = await serviceProvider5.clickProConnect();
    // Et je suis redirigé vers la page interaction
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
  });
});
