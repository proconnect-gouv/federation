import { identityProviders } from "#seed/identity-providers";
import { TestingBench, idpAuthorization, idpEndSession } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/reconciliation-pci.feature#L4-L34
  it("Chapitre 1: création d'un compte ProConnect Identité (ex MonComptePro)", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "albus@example.com"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("albus@example.com");
    // Et je suis redirigé vers la page login du fournisseur d'identité "moncomptepro"
    assert.equal(
      idpAuthorization(identityProvider.response.headers.location).origin,
      "https://moncomptepro.docker.dev-franceconnect.fr",
    );
    // Et j'utilise l'identité avec le sub "2balbus4ever"
    // Et je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: { sub: "2balbus4ever" },
    });
    // Alors je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // Et je mémorise le sub envoyé au fournisseur de service
    const spSub = userinfo.body.sub;
    // Et je clique sur le bouton de déconnexion
    const page = await serviceProvider.logout(token.body.id_token);
    assert.deepEqual(idpEndSession(page.endSession.headers.location), {
      endpoint: "https://moncomptepro.docker.dev-franceconnect.fr/session/end",
      idTokenHintIssuer: "https://moncomptepro.docker.dev-franceconnect.fr",
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
    // Chapitre 2: modification d'un FI qui masque le domaine de l'usager PCI
    // Etant donné que je navigue sur la page login d'exploitation
    // Et que je me connecte à exploitation en tant que "exploitant"
    // Et que je navigue vers la page gestion des fournisseurs d'identité
    // Et que je clique sur le bouton de modification du FI "fia2-low"
    // Et que j'ajoute la valeur "example.com" au champ "attachedEmailDomains" du formulaire de modification de FI
    // Quand je valide le formulaire de modification de FI
    await bench.updateIdentityProvider(identityProviders.mock_idp2.uid, {
      $addToSet: { attachedEmailDomains: "example.com" },
    });
    // Alors le message de confirmation de modification du FI "fia2-low" est affiché
    // Chapitre 3: connexion avec le nouveau FI, mais sub identique
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider2 = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que j'entre l'email "albus@example.com"
    // Quand je clique sur le bouton de connexion
    const identityProvider2 =
      await interaction2.continueWithEmail("albus@example.com");
    // Et je suis redirigé vers la page login du fournisseur d'identité "second FI"
    assert.equal(
      idpAuthorization(identityProvider2.response.headers.location).origin,
      "https://fia2-low.docker.dev-franceconnect.fr",
    );
    // Et j'utilise l'identité avec le sub "1more4albus"
    // Et je m'authentifie
    const signedIn2 = await identityProvider2.authenticate({
      account: { sub: "1more4albus" },
    });
    // Alors je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(signedIn2.code);
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
    // Et le sub transmis au fournisseur de service est identique au sub mémorisé
    assert.equal(userinfo2.body.sub, spSub);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/reconciliation-pci.feature#L45-L64
  it("La réconciliation ignore la casse de l'adresse email", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "minerva@example.com"
    // Quand je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "minerva@example.com",
    );
    // Et je suis redirigé vers la page login du fournisseur d'identité "moncomptepro"
    assert.equal(
      idpAuthorization(identityProvider.response.headers.location).origin,
      "https://moncomptepro.docker.dev-franceconnect.fr",
    );
    // Et j'utilise le compte usager avec l'email "minerva@polyfi.fr"
    // Et j'utilise l'identité avec le sub "minerva-mcp-sub"
    // Et je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: { email: "minerva@polyfi.fr", sub: "minerva-mcp-sub" },
    });
    // Et je mémorise le sub envoyé au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const spSub = userinfo.body.sub;
    // Et je clique sur le bouton de déconnexion
    const page = await serviceProvider.logout(token.body.id_token);
    assert.deepEqual(idpEndSession(page.endSession.headers.location), {
      endpoint: "https://moncomptepro.docker.dev-franceconnect.fr/session/end",
      idTokenHintIssuer: "https://moncomptepro.docker.dev-franceconnect.fr",
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
    const serviceProvider2 = bench.visitServiceProvider();
    // Etant donné que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que j'entre l'email "minerva@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider2 =
      await interaction2.continueWithEmail("minerva@fia1.fr");
    // Et je suis redirigé vers la page login du fournisseur d'identité "premier FI"
    assert.equal(
      idpAuthorization(identityProvider2.response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Et j'utilise le compte usager avec l'email "MINERVA@polyfi.fr"
    // Et j'utilise l'identité avec le sub "minerva-fia1-sub"
    // Et je m'authentifie
    const signedIn2 = await identityProvider2.authenticate({
      account: { email: "MINERVA@polyfi.fr", sub: "minerva-fia1-sub" },
    });
    // Alors je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(signedIn2.code);
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo2.status, 200);
    // Et le sub transmis au fournisseur de service est identique au sub mémorisé
    assert.equal(userinfo2.body.sub, spSub);
  });
});
