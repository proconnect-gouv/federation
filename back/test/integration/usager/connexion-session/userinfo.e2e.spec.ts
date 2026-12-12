import { serviceProviders } from "#seed/service-providers";
import {
  COMMUNE_DE_CLAMART_SIRET,
  MOCK_SP_QUERY,
  TestingBench,
  jwtPayload,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/87ece3a44516d099ffc12d84066fb5bee20d2033/quality/cypress/integration/usager/connexion-session.feature#L54-L79
  it("Session - le premier FS reçoit toujours l'identité de ma connexion après une connexion de mon compte depuis un autre navigateur", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET })
      .start();
    // Etant donné que les navigateurs sont réinitialisés
    // Et que j'utilise le navigateur "premier"
    // Et que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider({
      scope: `${MOCK_SP_QUERY.scope} siret`,
    });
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
    // Et que le siret transmis au fournisseur de service est le suivant "21920023500014"
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(userinfo.body.siret, COMMUNE_DE_CLAMART_SIRET);
    // Un autre navigateur : nouvelle session ProConnect et nouvelle authentification auprès du FI
    // Et que j'utilise le navigateur "second"
    const secondBrowser = bench.newAgent();
    // Et que je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        scope: `${MOCK_SP_QUERY.scope} siret`,
      },
      { agent: secondBrowser, serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider2 =
      await interaction2.continueWithEmail("test@fia1.fr");
    // Même compte ProConnect (même sub), mais une autre organisation
    // Et que j'utilise un compte usager d'une organisation privée
    // Et que je m'authentifie
    const signedIn2 = await identityProvider2.authenticate({
      account: { siret: "41816609600069" },
    });
    // Et que je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(signedIn2.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    // Et que le siret transmis au fournisseur de service est le suivant "41816609600069"
    const token2 = await serviceProvider2.token(signedIn2.code);
    const userinfo2 = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(jwtPayload(userinfo2.text).siret, "41816609600069");
    // Quand j'utilise le navigateur "premier"
    // Et que je navigue sur la page fournisseur de service "premier FS"
    // Et que je redemande les informations de l'usager
    const userinfo3 = await serviceProvider.userinfo(token.body.access_token);
    // Le premier FS lit l'identité de sa propre connexion, pas celle de la dernière connexion de ce sub
    // Alors le siret transmis au fournisseur de service est le suivant "21920023500014"
    assert.equal(userinfo3.body.siret, COMMUNE_DE_CLAMART_SIRET);
  });
});
