import { serviceProviders } from "#seed/service-providers";
import {
  TestingBench,
  callbackParams,
  dataAttribute,
  formOf,
  jwtPayload,
  mailLink,
  pagePath,
  submitForm,
  xdaEmojisForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/2348b0a93f9fa143bd6c12186ef1e87ffb4a2e5d/quality/cypress/integration/usager/xda.feature#L70-L101
    { reviewerAcr: "eidas2", requesterAcr: "eidas1-mfa" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/2348b0a93f9fa143bd6c12186ef1e87ffb4a2e5d/quality/cypress/integration/usager/xda.feature#L70-L102
    { reviewerAcr: "eidas1", requesterAcr: "eidas1" },
  ]) {
    it(`Le niveau de sécurité "${row.reviewerAcr}" de l'ordinateur RIE est plafonné à eidas1-mfa pour le nouvel appareil`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que la base de données est réinitialisée
      // Etant donné que les navigateurs sont réinitialisés
      // Quand j'utilise le navigateur "internet"
      // Et que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider({
        // Et que le fournisseur de service requiert le claim "acr"
        claims: { id_token: { acr: { essential: true } } },
      });
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "xda@fi-rie.fr"
      // Et que je clique sur le bouton de connexion
      const identityProvider =
        await interaction.continueWithEmail("xda@fi-rie.fr");
      // Et que la page d'avertissement d'utilisation du hybridge s'affiche
      const page = await serviceProvider.get(
        identityProvider.response.headers.location,
      );
      assert.equal(page.status, 200);
      assert.equal(pagePath(page), "/api/v2/rie-idp-warning");
      // Et que je clique sur le bouton "Autoriser depuis un poste sécurisé"
      const form = formOf(page.text, "Autoriser depuis un poste sécurisé");
      assert.ok(form);
      const page2 = await submitForm({
        agent: bench.agent,
        body: form.fields,
        path: form.action,
      });
      // Et que je suis redirigé vers la page du parcours d'authentification cross-device
      assert.equal(page2.status, 200);
      assert.match(
        pagePath(page2),
        /^\/api\/v2\/cross-device-authentication-flow\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      // Et que je mémorise l'URL de la page du parcours d'authentification cross-device
      const xdaFlowPath = pagePath(page2);
      // Et que je copie le lien contenu dans l'e-mail
      const xdaMail = bench.mails.findLast(({ to }) => to === "xda@fi-rie.fr");
      assert.ok(mailLink(xdaMail?.html));
      const rieBrowser = bench.newAgent();
      const serviceProvider2 = bench.visitServiceProvider(
        {
          // Et que depuis le navigateur RIE, j'accède au lien copié
          redirect_uri: serviceProviders.mock_sp1.redirect_uris[1],
        },
        { agent: rieBrowser },
      );
      const interaction2 = await serviceProvider2.clickProConnect();
      // Et que je me connecte au FI RIE avec l'email "xda@fi-rie.fr" et le niveau de sécurité "<reviewerAcr>"
      const identityProvider2 =
        await interaction2.continueWithEmail("xda@fi-rie.fr");
      const page3 = await serviceProvider2.get(
        identityProvider2.response.headers.location,
      );
      const form2 = formOf(page3.text, "Continuer ici");
      assert.ok(form2);
      const page4 = await submitForm({
        agent: rieBrowser,
        body: form2.fields,
        path: form2.action,
      });
      await serviceProvider2
        .atIdentityProvider(page4)
        .authenticate({ acr: row.reviewerAcr });
      const page5 = await serviceProvider2.get(
        "/api/v2/cross-device-authentication-requests",
      );
      // Et que je clique sur le bouton "Autoriser"
      const form3 = formOf(page5.text, "Autoriser la connexion");
      assert.ok(form3);
      await submitForm({
        agent: rieBrowser,
        body: form3.fields,
        path: form3.action,
      });
      // Et que j'utilise le navigateur "internet"
      // Et que j'affiche les emojis de la XDA
      const emojisForm = xdaEmojisForm(page2.text);
      assert.ok(emojisForm);
      const emojisDisplayed = await submitForm({
        agent: bench.agent,
        body: emojisForm.fields,
        path: emojisForm.action,
      });
      assert.equal(emojisDisplayed.status, 204);
      const serviceProvider3 = bench.visitServiceProvider(
        {
          // Et que depuis le navigateur RIE, j'accède au lien copié
          redirect_uri: serviceProviders.mock_sp1.redirect_uris[1],
        },
        { agent: rieBrowser },
      );
      await serviceProvider3.clickProConnect();
      const page7 = await serviceProvider3.get(
        "/api/v2/cross-device-authentication-requests",
      );
      // Et que je clique sur le bouton "Autoriser"
      const form4 = formOf(page7.text, "Autoriser la connexion");
      assert.ok(form4);
      const page8 = await submitForm({
        agent: rieBrowser,
        body: form4.fields,
        path: form4.action,
      });
      // Et que je clique sur le bouton "Les émojis correspondent"
      const form5 = formOf(page8.text, "Les émojis correspondent");
      assert.ok(form5);
      const page9 = await submitForm({
        agent: rieBrowser,
        body: form5.fields,
        path: form5.action,
      });
      // Et que je vois que la demande d'authentification cross-device est approuvée sur l'ordinateur RIE
      assert.equal(page9.status, 200);
      assert.match(
        pagePath(page9),
        /^\/api\/v2\/cross-device-authentication-requests\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      const reviewStatus = await rieBrowser.get(`${pagePath(page9)}/status`);
      assert.equal(reviewStatus.body.status, "approved");
      // Et que j'utilise le navigateur "internet"
      // Et que je suis sur l'URL mémorisée de la page du parcours d'authentification cross-device
      const page10 = await serviceProvider.get(xdaFlowPath);
      // Et que je vois que l'authentification cross-device est approuvée
      assert.equal(dataAttribute(page10.text, "status"), "approved");
      // Quand je clique sur le bouton "Continuer"
      const form6 = formOf(page10.text, "Continuer");
      assert.ok(form6);
      const page11 = await submitForm({
        agent: bench.agent,
        body: form6.fields,
        path: form6.action,
      });
      // Alors je suis connecté au fournisseur de service
      const token = await serviceProvider.token(
        callbackParams(page11.headers.location).get("code"),
      );
      const userinfo = await serviceProvider.userinfo(token.body.access_token);
      assert.equal(token.status, 200);
      assert.equal(userinfo.status, 200);
      // Et la cinématique a utilisé le niveau de sécurité "<requesterAcr>"
      const idToken = jwtPayload(token.body.id_token);
      assert.equal(idToken.acr, row.requesterAcr);
    });
  }
});
