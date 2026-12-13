import { serviceProviders } from "#seed/service-providers";
import {
  TestingBench,
  callbackParams,
  cookieValue,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/8b065587047e1d6527504bcf5eb8345da9db2c26/quality/cypress/integration/usager/connexion-session.feature#L5-L9
  it("Session avec SSO activé - Nouvelle session créée lors de l'appel à authorize (1ère connexion)", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Quand je clique sur le bouton ProConnect
    await serviceProvider.clickProConnect();
    // Et le cookie "pc_session_id" est présent
    assert.ok(cookieValue(bench.agent, "pc_session_id"));
    // Et l'événement "FC_AUTHORIZE_INITIATED" est journalisé avec "browsingSessionId" "non null" et "sessionId" "non null"
    const event = bench.lastEvent("FC_AUTHORIZE_INITIATED");
    assert.ok(event);
    assert.match(event.browsingSessionId as string, /^.+$/);
    assert.match(event.sessionId as string, /^.+$/);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/8b065587047e1d6527504bcf5eb8345da9db2c26/quality/cypress/integration/usager/connexion-session.feature#L11-L43
  it("Session avec SSO activé - Nouvelle session initialisée lors de l'appel à authorize (2ème connexion)", async () => {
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
    // Et que le cookie "pc_session_id" est présent
    assert.ok(cookieValue(bench.agent, "pc_session_id"));
    // Et que je mémorise la valeur du cookie "pc_session_id"
    const cookie = cookieValue(bench.agent, "pc_session_id");
    // Evènement SP_REQUESTED_FC_USERINFO: première cinématique finalisée
    // Et que l'événement "SP_REQUESTED_FC_USERINFO" est journalisé
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(userinfo.status, 200);
    assert.ok(bench.lastEvent("SP_REQUESTED_FC_USERINFO"));
    // Et que je mémorise la valeur "browsingSessionId" de l'événement "SP_REQUESTED_FC_USERINFO"
    const browsingSessionId = bench.lastEvent(
      "SP_REQUESTED_FC_USERINFO",
    )?.browsingSessionId;
    // Et que je mémorise la valeur "sessionId" de l'événement "SP_REQUESTED_FC_USERINFO"
    const sessionId = bench.lastEvent("SP_REQUESTED_FC_USERINFO")?.sessionId;
    // Quand je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {},
      { serviceProvider: "mock_sp2" },
    );
    // Et je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(interaction2.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    // Et je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(
      callbackParams(interaction2.response.headers.location).get("code"),
    );
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
    // le cookie n'est pas supprimé en fin de cinématique
    // Et le cookie "pc_session_id" est présent
    assert.ok(cookieValue(bench.agent, "pc_session_id"));
    // Et la valeur du cookie "pc_session_id" est identique
    assert.equal(cookieValue(bench.agent, "pc_session_id"), cookie);
    // Evènement FC_AUTHORIZE_INITIATED: cinématique SSO initialisée avec nouveau sessionId
    // Et l'événement "FC_AUTHORIZE_INITIATED" est journalisé
    assert.ok(bench.lastEvent("FC_AUTHORIZE_INITIATED"));
    // Et la valeur "browsingSessionId" est identique dans l'événement "FC_AUTHORIZE_INITIATED"
    assert.equal(
      bench.lastEvent("FC_AUTHORIZE_INITIATED")?.browsingSessionId,
      browsingSessionId,
    );
    // Et la valeur "sessionId" est identique dans l'événement "FC_AUTHORIZE_INITIATED"
    assert.equal(
      bench.lastEvent("FC_AUTHORIZE_INITIATED")?.sessionId,
      sessionId,
    );
    // Et je mémorise la valeur "sessionId" de l'événement "FC_AUTHORIZE_INITIATED"
    const sessionId2 = bench.lastEvent("FC_AUTHORIZE_INITIATED")?.sessionId;
    // Et l'événement "FC_SSO_INITIATED" est journalisé
    assert.ok(bench.lastEvent("FC_SSO_INITIATED"));
    // Evènement FC_VERIFIED: sessionId non changé
    // Et l'événement "FC_VERIFIED" est journalisé
    assert.ok(bench.lastEvent("FC_VERIFIED"));
    // Et la valeur "browsingSessionId" est identique dans l'événement "FC_VERIFIED"
    assert.equal(
      bench.lastEvent("FC_VERIFIED")?.browsingSessionId,
      browsingSessionId,
    );
    // Et la valeur "sessionId" est identique dans l'événement "FC_VERIFIED"
    assert.equal(bench.lastEvent("FC_VERIFIED")?.sessionId, sessionId2);
    // Evènement SP_REQUESTED_FC_USERINFO: les données de session sont accessibles depuis le back channel
    // Et l'événement "SP_REQUESTED_FC_USERINFO" est journalisé
    assert.ok(bench.lastEvent("SP_REQUESTED_FC_USERINFO"));
    // Et la valeur "browsingSessionId" est identique dans l'événement "SP_REQUESTED_FC_USERINFO"
    assert.equal(
      bench.lastEvent("SP_REQUESTED_FC_USERINFO")?.browsingSessionId,
      browsingSessionId,
    );
    // Et la valeur "sessionId" est identique dans l'événement "SP_REQUESTED_FC_USERINFO"
    assert.equal(
      bench.lastEvent("SP_REQUESTED_FC_USERINFO")?.sessionId,
      sessionId2,
    );
  });
});
