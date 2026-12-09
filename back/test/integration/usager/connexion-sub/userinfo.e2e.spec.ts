import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  idpEndSession,
  jwtPayload,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sub.feature#L5-L23
  it("retourne le même sub à deux FS différents quand j'utilise la même identité", async () => {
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
    // Et que je mémorise le sub envoyé au fournisseur de service
    const spSub = userinfo.body.sub;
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
    // Quand je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {},
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider2 =
      await interaction2.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn2 = await identityProvider2.authenticate();
    // Et que je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(signedIn2.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    // Et que je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(signedIn2.code);
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
    // Alors le sub transmis au fournisseur de service est identique au sub mémorisé
    assert.equal(jwtPayload(userinfo2.text).sub, spSub);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sub.feature#L25-L43
  it("retourne le même sub pour une reconnexion sur un même FS avec la même identité", async () => {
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
    // Et que je mémorise le sub envoyé au fournisseur de service
    const spSub = userinfo.body.sub;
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
    // Quand je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider2 = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider2 =
      await interaction2.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn2 = await identityProvider2.authenticate();
    // Et que je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn2.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et que je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(signedIn2.code);
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
    // Alors le sub transmis au fournisseur de service est identique au sub mémorisé
    assert.equal(userinfo2.body.sub, spSub);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sub.feature#L45-L54
  it("vérifie qu'un account n'est pas retrouvé si un FI utilise un sub existant dans un autre FI", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que je suis redirigé vers la page interaction
    assert.ok(
      interaction.response.text.includes(
        'data-testid="interaction-connection-button"',
      ),
    );
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Le sub "s7Ht2K9pL5mN8vX3cR4wQ" correspond au fia2 dans un accountFca existant
    // Quand j'utilise l'identité avec le sub "s7Ht2K9pL5mN8vX3cR4wQ"
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: { sub: "s7Ht2K9pL5mN8vX3cR4wQ" },
    });
    // Alors le sub transmis au fournisseur de service n'est pas le suivant "d68cec59-ed65-48ab-bfbf-1ca65dd807f8"
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(userinfo.status, 200);
    assert.match(
      userinfo.body.sub,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    assert.notEqual(userinfo.body.sub, "d68cec59-ed65-48ab-bfbf-1ca65dd807f8");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sub.feature#L56-L77
  it("retourne le sub déjà enregistré pour deux identités connues qui sont rattachées à un même sub dans ProConnect", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que je suis redirigé vers la page interaction
    assert.ok(
      interaction.response.text.includes(
        'data-testid="interaction-connection-button"',
      ),
    );
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand j'utilise l'identité avec le sub "e3322382e75c0d0a8e95f80af703932bd3c38f940aa59ad08b1cb4900998578c"
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: {
        sub: "e3322382e75c0d0a8e95f80af703932bd3c38f940aa59ad08b1cb4900998578c",
      },
    });
    // Alors le sub transmis au fournisseur de service est le suivant "d68cec59-ed65-48ab-bfbf-1ca65dd807f8"
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(userinfo.body.sub, "d68cec59-ed65-48ab-bfbf-1ca65dd807f8");
    // Et que je mémorise le sub envoyé au fournisseur de service
    const spSub = userinfo.body.sub;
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
    // Quand je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider2 = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que je suis redirigé vers la page interaction
    assert.ok(
      interaction2.response.text.includes(
        'data-testid="interaction-connection-button"',
      ),
    );
    // Et que j'entre l'email "test@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider2 =
      await interaction2.continueWithEmail("test@fia2.fr");
    // Quand j'utilise l'identité avec le sub "s7Ht2K9pL5mN8vX3cR4wQ"
    // Et que je m'authentifie
    const signedIn2 = await identityProvider2.authenticate({
      account: { sub: "s7Ht2K9pL5mN8vX3cR4wQ" },
    });
    // Alors le sub transmis au fournisseur de service est le suivant "d68cec59-ed65-48ab-bfbf-1ca65dd807f8"
    const token2 = await serviceProvider2.token(signedIn2.code);
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(userinfo2.body.sub, "d68cec59-ed65-48ab-bfbf-1ca65dd807f8");
    // Alors le sub transmis au fournisseur de service est identique au sub mémorisé
    assert.equal(userinfo2.body.sub, spSub);
  });
});
