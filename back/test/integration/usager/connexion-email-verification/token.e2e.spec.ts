import {
  TestingBench,
  alertMessage,
  buttonLabels,
  callbackParams,
  dataAttribute,
  formOf,
  idpAuthorization,
  jwtPayload,
  otpCode,
  pagePath,
  submitForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-verification.feature#L42-L59
  it("on vérifie mon e-mail, je rentre le bon code", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que la base de données est réinitialisée
      // Et que le fournisseur de service requiert le claim "acr" avec les valeurs "eidas0-mfa eidas1-mfa eidas2 eidas3"
      // Et que le fournisseur de service requiert le claim "amr"
      claims: {
        id_token: {
          acr: {
            essential: true,
            values: ["eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3"],
          },
          amr: { essential: true },
        },
      },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "pc@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail("pc@fia2.fr");
    // Et que j'utilise un compte usager dont le FI fournit un amr "pwd"
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1"
    // Et que la page du FI n'affiche pas de requestedAcrs
    const idpRequest = idpAuthorization(
      identityProvider.response.headers.location,
    );
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      {
        acr_values: null,
        claims: {
          id_token: {
            amr: null,
            acr: { essential: true, values: ["eidas1", "eidas2", "eidas3"] },
          },
        },
      },
    );
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate({
      amr: ["pwd"],
      acr: "eidas1",
    });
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
    // Alors la cinématique a utilisé le niveau de sécurité "eidas1-mfa"
    const token = await serviceProvider.token(
      callbackParams(page.headers.location).get("code"),
    );
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas1-mfa");
    // Et la cinématique a renvoyé l'amr "pwd,mail"
    assert.deepEqual(idToken.amr, ["pwd", "mail"]);
  });
});
