import { serviceProviders } from "#seed/service-providers";
import { TestingBench, cookieValue, idpEndSession, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/session/end/confirm", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/deconnexion-usager.feature#L4-L17
  it("Déconnexion d'un usager avec log métier", async () => {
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
    // Et que je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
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
    // Et je suis redirigé vers la page fournisseur de service "par défaut"
    // Et le cookie "pc_session_id" est supprimé
    assert.equal(cookieValue(bench.agent, "pc_session_id"), undefined);
    // Et l'événement "SP_REQUESTED_LOGOUT" est journalisé
    assert.ok(bench.lastEvent("SP_REQUESTED_LOGOUT"));
    // Et l'événement "FC_REQUESTED_LOGOUT_FROM_IDP" est journalisé
    assert.ok(bench.lastEvent("FC_REQUESTED_LOGOUT_FROM_IDP"));
    // Et l'événement "FC_SESSION_TERMINATED" est journalisé
    assert.ok(bench.lastEvent("FC_SESSION_TERMINATED"));
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/deconnexion-usager.feature#L19-L30
  it("Déconnexion d'un usager avec un FS sans redirection post logout redirect uri", async () => {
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
    // Et que je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // Quand je clique sur le bouton de déconnexion sans redirection
    const page = await serviceProvider.logout(token.body.id_token, {
      postLogoutRedirect: false,
    });
    assert.deepEqual(idpEndSession(page.endSession.headers.location), {
      endpoint: "https://fia1-low.docker.dev-franceconnect.fr/session/end",
      idTokenHintIssuer: "https://fia1-low.docker.dev-franceconnect.fr",
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
    // Alors je suis redirigé vers la page de déconnexion
    assert.ok(
      page.response.text.includes(
        "Vous êtes bien déconnecté, vous pouvez fermer votre navigateur.",
      ),
    );
    // Et l'événement "SP_REQUESTED_LOGOUT" est journalisé
    assert.ok(bench.lastEvent("SP_REQUESTED_LOGOUT"));
    // Et l'événement "FC_REQUESTED_LOGOUT_FROM_IDP" est journalisé
    assert.ok(bench.lastEvent("FC_REQUESTED_LOGOUT_FROM_IDP"));
    // Et l'événement "FC_SESSION_TERMINATED" est journalisé
    assert.ok(bench.lastEvent("FC_SESSION_TERMINATED"));
  });
});
