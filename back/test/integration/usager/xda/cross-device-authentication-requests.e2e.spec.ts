import { serviceProviders } from "#seed/service-providers";
import {
  TestingBench,
  formOf,
  pagePath,
  submitForm,
  xdaRequestDates,
  xdaRequestIds,
  xdaRequestLocations,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/cross-device-authentication-requests", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/2348b0a93f9fa143bd6c12186ef1e87ffb4a2e5d/quality/cypress/integration/usager/xda.feature#L104-L118
  it("Accès aux demandes d'authentification cross-device depuis le bouton du fournisseur de service", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIpGeolocation({
        "203.0.112.7": Response.json({
          city: { names: { fr: "Lyon" } },
          country: { names: { fr: "France" } },
        }),
      })
      .start();
    bench.agent.set("X-Forwarded-For", "203.0.112.7");
    // Etant donné que la base de données est réinitialisée
    // Etant donné que les navigateurs sont réinitialisés
    // Quand j'utilise le navigateur "internet"
    // Et que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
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
      /^\/api\/v2\/cross-device-authentication-flow\/[0-9a-f]{24}$/,
    );
    // Et que j'utilise le navigateur "RIE"
    const rieBrowser = bench.newAgent();
    // Et que je navigue sur la page fournisseur de service
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que je clique sur le bouton "Voir les appareils en attente de vérification"
        redirect_uri: serviceProviders.mock_sp1.redirect_uris[1],
      },
      { agent: rieBrowser },
    );
    const interaction2 = await serviceProvider2.clickProConnect();
    // Et que je me connecte au FI RIE avec l'email "xda@fi-rie.fr"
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
    await serviceProvider2.atIdentityProvider(page4).authenticate();
    const page5 = await serviceProvider2.get(
      "/api/v2/cross-device-authentication-requests",
    );
    // Alors je vois une seule demande d'authentification cross-device
    assert.equal(xdaRequestIds(page5.text).length, 1);
    assert.equal(xdaRequestDates(page5.text).length, 1);
    assert.ok(
      xdaRequestDates(page5.text).every(
        (date) => !Number.isNaN(Date.parse(date)),
      ),
    );
    // Migrated from https://github.com/proconnect-gouv/federation/blob/f75946570386729e6a60efd2764e5f06c3e426c1/quality/cypress/integration/usager/xda.feature#L35
    // Et la demande d'authentification cross-device vient de "La Bussière, France"
    assert.deepEqual(xdaRequestLocations(page5.text), ["Lyon, France"]);
  });
});
