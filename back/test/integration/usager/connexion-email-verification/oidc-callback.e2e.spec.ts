import {
  TestingBench,
  alertMessage,
  formOf,
  otpCode,
  pagePath,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/oidc-callback", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-verification.feature#L98-L119
  it("un attaquant ne peut pas réutiliser la vérification de son propre e-mail pour se connecter avec mon compte", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que la base de données est réinitialisée
      // Et que le fournisseur de service requiert le claim "acr" avec la valeur "eidas1-mfa"
      claims: { id_token: { acr: { essential: true, value: "eidas1-mfa" } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "pc+attaquant@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "pc+attaquant@fia2.fr",
    );
    // Et que j'utilise le compte usager avec l'email "pc+attaquant@fia2.fr"
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1"
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: { email: "pc+attaquant@fia2.fr" },
      acr: "eidas1",
    });
    // Et que je suis redirigé vers la page de vérification de l'email
    assert.equal(signedIn.response.status, 200);
    assert.equal(pagePath(signedIn.response), "/api/v2/verify-email");
    // Et qu'un e-mail a été envoyé à "pc+attaquant@fia2.fr"
    assert.equal(
      alertMessage(signedIn.response.text, "info"),
      "Vérifiez les emails envoyés à pc+attaquant@fia2.fr.",
    );
    // Et que je valide le code de confirmation reçu par e-mail sans poursuivre la cinématique
    const mail = bench.mails.findLast(
      ({ to }) => to === "pc+attaquant@fia2.fr",
    );
    assert.ok(mail?.html);
    const form = formOf(signedIn.response.text, "Continuer");
    assert.ok(form);
    const verified = await bench.agent
      .post(form.action)
      .type("form")
      .send({ ...form.fields, verify_email_token: otpCode(mail.html) });
    assert.equal(verified.status, 302);
    assert.match(verified.headers.location, /\/interaction\/.+\/verify$/);
    // Le FI de test garde sa propre session : sans cela, il reconnecterait
    // silencieusement l'attaquant au lieu d'afficher son formulaire de connexion.
    // Et que je supprime les cookies du fournisseur d'identité "second FI"
    // Et que je relance une connexion avec l'email "pc+victime@fia2.fr" dans la même session
    const form2 = formOf(signedIn.response.text, "Continuer");
    assert.ok(form2);
    const identityProvider2 = await serviceProvider.atIdentityProvider(
      await bench.agent.post("/api/v2/redirect-to-idp").type("form").send({
        csrfToken: form2.fields.csrfToken,
        email: "pc+victime@fia2.fr",
      }),
    );
    // Et que j'utilise le compte usager avec l'email "pc+victime@fia2.fr"
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1"
    // Quand je m'authentifie
    const signedIn2 = await identityProvider2.authenticate({
      account: { email: "pc+victime@fia2.fr" },
      acr: "eidas1",
    });
    // Alors je suis redirigé vers la page de vérification de l'email
    assert.equal(signedIn2.response.status, 200);
    assert.equal(pagePath(signedIn2.response), "/api/v2/verify-email");
    // Et un e-mail a été envoyé à "pc+victime@fia2.fr"
    assert.equal(
      alertMessage(signedIn2.response.text, "info"),
      "Vérifiez les emails envoyés à pc+victime@fia2.fr.",
    );
  });
});
