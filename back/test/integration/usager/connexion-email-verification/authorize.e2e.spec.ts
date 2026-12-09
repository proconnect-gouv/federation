import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  alertMessage,
  buttonLabels,
  callbackParams,
  dataAttribute,
  formOf,
  jwtPayload,
  otpCode,
  pagePath,
  spCallback,
  submitForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-verification.feature#L61-L79
  it("la session est ré-utilisée si un autre fournisseur de service demande le même ACR", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "acr" avec la valeur "eidas1-mfa"
      claims: { id_token: { acr: { essential: true, value: "eidas1-mfa" } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "pc@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail("pc@fia2.fr");
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1"
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate({ acr: "eidas1" });
    // Et que je suis redirigé vers la page de vérification de l'email
    assert.equal(response.status, 200);
    assert.equal(pagePath(response), "/api/v2/verify-email");
    // Et qu'un e-mail a été envoyé à "pc@fia2.fr"
    assert.equal(
      alertMessage(response.text, "info"),
      "Vérifiez les emails envoyés à pc@fia2.fr.",
    );
    // Et que je vois un bouton "Recevoir un nouveau code" désactivé
    assert.ok(buttonLabels(response.text).includes("Recevoir un nouveau code"));
    assert.ok(
      Date.parse(dataAttribute(response.text, "countdown-end-date")) >
        Date.now(),
    );
    // Et que je rentre le code de confirmation reçu par e-mail
    const mail = bench.mails.findLast(({ to }) => to === "pc@fia2.fr");
    assert.ok(mail?.html);
    const form = formOf(response.text, "Continuer");
    assert.ok(form);
    const page = await submitForm({
      agent: bench.agent,
      body: { ...form.fields, verify_email_token: otpCode(mail.html) },
      path: form.action,
    });
    // Et que je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(page.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et que la cinématique a utilisé le niveau de sécurité "eidas1-mfa"
    const token = await serviceProvider.token(
      callbackParams(page.headers.location).get("code"),
    );
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas1-mfa");
    // Et que je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service requiert le claim "acr" avec la valeur "eidas1-mfa"
        claims: { id_token: { acr: { essential: true, value: "eidas1-mfa" } } },
      },
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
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
    const userinfo = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo.status, 200);
  });
});
