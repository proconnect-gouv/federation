import { identityProviders } from "#seed/identity-providers";
import {
  TestingBench,
  callbackParams,
  formOf,
  idpAuthorization,
  jwtPayload,
  otpCode,
  pagePath,
  submitForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

// A partner refuses that ProConnect Identité imposes a TOTP on its
// agents on its email domain. A copy of the ProConnect Identité configuration,
// marked as not MFA compliant, serves their domain: the federation does not
// forward the MFA requirement, and verifies the email itself.
const pciCopy = {
  ...identityProviders.mock_pci,
  uid: "3f1c2a8e-5b7d-4e6f-9a0b-1c2d3e4f5a6b",
  name: "moncomptepro-sans-mfa",
  title: "Identity Provider MonComptePro sans MFA",
  attachedEmailDomains: [] as string[],
  isMfaCompliant: false,
};

const EMAIL = "agent@partenaire.gouv.fr";
const MFA_CLAIMS = {
  id_token: {
    acr: {
      essential: true,
      values: ["eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3"],
    },
    amr: { essential: true },
  },
};
const SCOPE = "openid email given_name usual_name idp_id";

async function startBench() {
  return TestingBench.create()
    .withDevelopmentSeed()
    .withIdentityProvider(pciCopy)
    .withConfig({
      App: { defaultIdpAliasIds: [pciCopy.uid] },
      // partenaire.gouv.fr has no MX record
      EmailValidator: { domainWhitelist: ["partenaire.gouv.fr"] },
    })
    .start();
}

async function signIn(
  bench: TestingBench,
  { idpSub, expectedIdpId }: { idpSub: string; expectedIdpId: string },
) {
  const agent = bench.newAgent();
  const serviceProvider = bench.visitServiceProvider(
    { scope: SCOPE },
    { agent },
  );
  const interaction = await serviceProvider.clickProConnect();
  const identityProvider = await interaction.continueWithEmail(EMAIL);
  const signedIn = await identityProvider.authenticate({
    account: { sub: idpSub },
    acr: "eidas1",
    amr: ["pwd"],
  });
  const token = await serviceProvider.token(signedIn.code);
  const userinfo = await serviceProvider.userinfo(token.body.access_token);
  assert.equal(userinfo.status, 200);
  assert.equal(userinfo.body.idp_id, expectedIdpId);
  return userinfo.body.sub as string;
}

async function signInWithMfaThroughPciCopy(
  bench: TestingBench,
  { idpSub }: { idpSub: string },
) {
  const agent = bench.newAgent();
  // Etant donné que le fournisseur de service requiert le claim "acr" avec les valeurs "eidas0-mfa eidas1-mfa eidas2 eidas3"
  const serviceProvider = bench.visitServiceProvider(
    { claims: MFA_CLAIMS, scope: SCOPE },
    { agent },
  );
  // Et que je clique sur le bouton ProConnect
  const interaction = await serviceProvider.clickProConnect();
  // Et que j'entre l'email "agent@partenaire.gouv.fr"
  const identityProvider = await interaction.continueWithEmail(EMAIL);
  // Alors l'exigence d'acr du FS n'est pas transmise à la copie de ProConnect Identité, qui doit seulement garantir au moins eidas1 sans MFA
  const idpRequest = idpAuthorization(
    identityProvider.response.headers.location,
  );
  assert.deepEqual(
    {
      acr_values: idpRequest.acr_values,
      claims: idpRequest.claims,
      origin: idpRequest.origin,
    },
    {
      acr_values: null,
      claims: {
        id_token: {
          amr: null,
          acr: { essential: true, values: ["eidas1", "eidas2", "eidas3"] },
        },
      },
      origin: "https://moncomptepro.docker.dev-franceconnect.fr",
    },
  );
  // Quand je m'authentifie sur la copie de ProConnect Identité, qui garantit un niveau de sécurité "eidas0" et fournit l'amr "pwd,mail"
  const { response } = await identityProvider.authenticate({
    account: { sub: idpSub },
    acr: "eidas0",
    amr: ["pwd", "mail"],
  });
  // Alors la fédération me demande le code envoyé par e-mail, malgré l'amr "mail"
  assert.equal(pagePath(response), "/api/v2/verify-email");
  const mail = bench.mails.findLast(({ to }) => to === EMAIL);
  assert.ok(mail?.html);
  // Quand je rentre le code de confirmation reçu par e-mail
  const form = formOf(response.text, "Continuer");
  assert.ok(form);
  const page = await submitForm({
    agent,
    body: { ...form.fields, verify_email_token: otpCode(mail.html) },
    path: form.action,
  });
  // Alors je suis connecté au fournisseur de service en "eidas0-mfa", avec l'amr "pwd,mail"
  const token = await serviceProvider.token(
    callbackParams(page.headers.location).get("code"),
  );
  const idToken = jwtPayload(token.body.id_token);
  assert.deepEqual(
    { acr: idToken.acr, amr: idToken.amr },
    { acr: "eidas0-mfa", amr: ["pwd", "mail"] },
  );
  // Et par la copie de ProConnect Identité
  const userinfo = await serviceProvider.userinfo(token.body.access_token);
  assert.equal(userinfo.status, 200);
  assert.equal(userinfo.body.idp_id, pciCopy.uid);
  return userinfo.body.sub as string;
}

async function movePartnerToItsOwnIdp(bench: TestingBench) {
  await bench.updateIdentityProvider(pciCopy.uid, {
    $set: { attachedEmailDomains: [] },
  });
  await bench.updateIdentityProvider(identityProviders.mock_idp1.uid, {
    $addToSet: { attachedEmailDomains: "partenaire.gouv.fr" },
  });
}

describe("POST /api/v2/token", () => {
  it("un agent partenaire déjà connu de ProConnect Identité passe par la copie sans MFA, puis par le FI du partenaire, et garde son sub", async () => {
    await using bench = await startBench();
    // Chapitre 1: l'agent se connecte par ProConnect Identité, son domaine n'étant rattaché à aucun FI
    const spSub = await signIn(bench, {
      idpSub: "partner-pci-sub",
      expectedIdpId: identityProviders.mock_pci.uid,
    });
    // Chapitre 2: le domaine "partenaire.gouv.fr" est rattaché à la copie de ProConnect Identité
    await bench.updateIdentityProvider(pciCopy.uid, {
      $addToSet: { attachedEmailDomains: "partenaire.gouv.fr" },
    });
    const copySub = await signInWithMfaThroughPciCopy(bench, {
      idpSub: "partner-pci-sub",
    });
    // Et le sub transmis au fournisseur de service est inchangé
    assert.equal(copySub, spSub);
    // Chapitre 3: le partenaire passe à son propre FI
    await movePartnerToItsOwnIdp(bench);
    const ownIdpSub = await signIn(bench, {
      idpSub: "partner-own-idp-sub",
      expectedIdpId: identityProviders.mock_idp1.uid,
    });
    // Alors le sub transmis au fournisseur de service est inchangé
    assert.equal(ownIdpSub, spSub);
  });

  it("un nouvel agent partenaire dont la première connexion passe par la copie sans MFA garde son sub sur le FI du partenaire", async () => {
    await using bench = await startBench();
    // Chapitre 1: le domaine "partenaire.gouv.fr" est rattaché à la copie de ProConnect Identité dès la première connexion
    await bench.updateIdentityProvider(pciCopy.uid, {
      $addToSet: { attachedEmailDomains: "partenaire.gouv.fr" },
    });
    const spSub = await signInWithMfaThroughPciCopy(bench, {
      idpSub: "partner-pci-sub",
    });
    // Chapitre 2: retour par ProConnect Identité lui-même
    await bench.updateIdentityProvider(pciCopy.uid, {
      $set: { attachedEmailDomains: [] },
    });
    const pciSub = await signIn(bench, {
      idpSub: "partner-pci-sub",
      expectedIdpId: identityProviders.mock_pci.uid,
    });
    assert.equal(pciSub, spSub);
    // Chapitre 3: le partenaire passe à son propre FI
    await movePartnerToItsOwnIdp(bench);
    const ownIdpSub = await signIn(bench, {
      idpSub: "partner-own-idp-sub",
      expectedIdpId: identityProviders.mock_idp1.uid,
    });
    // Alors le sub transmis au fournisseur de service est inchangé
    assert.equal(ownIdpSub, spSub);
  });
});
