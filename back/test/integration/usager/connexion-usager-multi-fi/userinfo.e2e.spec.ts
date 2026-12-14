import { identityProviders } from "#seed/identity-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  formOf,
  identityProviderChoices,
  idpAuthorization,
  pagePath,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const integ01IdentityProvider = (name: string, title: string, alg: string) => {
  const url = `https://${name}.integ01.dev-agentconnect.fr`;
  return {
    ...identityProviders.mock_idp1,
    discoveryUrl: `${url}/.well-known/openid-configuration`,
    id_token_signed_response_alg: alg,
    name,
    title,
    uid: name,
    url,
  };
};

describe("GET /api/v2/userinfo", () => {
  for (const { idp, titles } of [
    {
      // Migrated from https://github.com/proconnect-gouv/federation/blob/8835f4a5523598314f2bf01d1e45d8ee03574527/quality/cypress/integration/usager/connexion-usager-multi-fi.feature#L4-L32
      idp: integ01IdentityProvider(
        "fia1v2",
        "Identity Provider 1 - HS256",
        "HS256",
      ),
      titles: [
        "Identity Provider 1 - eIDAS faible - ES256",
        "Identity Provider 1 - HS256",
        "Identity Provider 2 - eIDAS faible - RS256",
        "Autre (via ProConnect Identité)",
      ],
    },
    {
      // Migrated from https://github.com/proconnect-gouv/federation/blob/8835f4a5523598314f2bf01d1e45d8ee03574527/quality/cypress/integration/usager/connexion-usager-multi-fi.feature#L4-L33
      idp: integ01IdentityProvider(
        "fia2v2",
        "Identity Provider 2 - ES256",
        "ES256",
      ),
      titles: [
        "Identity Provider 1 - eIDAS faible - ES256",
        "Identity Provider 2 - eIDAS faible - RS256",
        "Identity Provider 2 - ES256",
        "Autre (via ProConnect Identité)",
      ],
    },
  ]) {
    it(`Connexion d'un usager au FI ${idp.title}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .withIdentityProvider(idp)
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider({
        // Et que le fournisseur de service requiert l'accès aux informations du scope "tous les scopes"
        scope:
          "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt idp_id idp_acr custom roles organization_label",
      });
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Alors le bouton "Continuer" est "désactivé"
      // Et que j'entre l'email "test@polyfi.fr"
      // Alors le bouton "Continuer" est "activé"
      // Quand je clique sur le bouton de connexion
      const selection = await interaction.continueWithEmail("test@polyfi.fr");
      // Alors je suis redirigé vers la page permettant la selection d'un fournisseur d'identité
      const page = await serviceProvider.get(
        selection.response.headers.location,
      );
      assert.equal(page.status, 200);
      assert.equal(pagePath(page), "/api/v2/identity-provider-selection");
      assert.deepEqual(
        identityProviderChoices(page.text).map(({ title }) => title),
        titles,
      );
      // Alors le bouton "Continuer" est "désactivé"
      // Quand je clique sur le fournisseur d'identité "<idpLabel>"
      const choice = identityProviderChoices(page.text).find(
        ({ title }) => title === idp.title,
      );
      assert.ok(choice);
      // Et le bouton "Continuer" est "activé"
      // Et je clique sur le bouton Continuer
      const form = formOf(page.text, "Continuer");
      assert.ok(form);
      const identityProvider = serviceProvider.atIdentityProvider(
        await bench.agent
          .post(form.action)
          .type("form")
          .send({ ...form.fields, identityProviderUid: choice.uid }),
      );
      // Et je suis redirigé vers la page login du fournisseur d'identité "<idpName>"
      assert.equal(
        idpAuthorization(identityProvider.response.headers.location).origin,
        new URL(idp.url).origin,
      );
      // Et je m'authentifie
      const signedIn = await identityProvider.authenticate();
      // Alors je suis redirigé vers la page fournisseur de service "par défaut"
      assert.equal(
        spCallback(signedIn.response.headers.location).redirectUri,
        MOCK_SP_QUERY.redirect_uri,
      );
      // Et je suis connecté au fournisseur de service
      const token = await serviceProvider.token(signedIn.code);
      const userinfo = await serviceProvider.userinfo(token.body.access_token);
      assert.equal(token.status, 200);
      assert.equal(userinfo.status, 200);
      // Et le fournisseur de service "par défaut" a accès aux informations du scope "tous les scopes" en provenance du FI "<idpName>"
      assert.equal(userinfo.body.idp_id, idp.uid);
    });
  }
});
