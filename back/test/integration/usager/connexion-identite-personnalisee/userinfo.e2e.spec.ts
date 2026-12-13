import { identityProviders } from "#seed/identity-providers";
import {
  COMMUNE_DE_CLAMART_SIRET,
  MOCK_SP_QUERY,
  TestingBench,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-identite-personnalisee.feature#L3-L12
  it("Connexion d'un usager - claim phone_number non renvoyé si mauvais format", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({
        belonging_population: "agent",
        "chorusdt:matricule": "USER_AGC",
        "chorusdt:societe": "CHT",
        given_name: "John",
        organizational_unit: "comptabilite",
        phone_number: "+49 000 000000",
        siren: "219200235",
        siret: COMMUNE_DE_CLAMART_SIRET,
        uid: "1",
        usual_name: "Doe",
        email_verified: false,
        phone_number_verified: false,
      })
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert l'accès aux informations des scopes "tous les scopes"
      scope:
        "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt idp_id idp_acr custom roles organization_label",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand j'utilise un compte usager avec téléphone incorrect
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: { phone_number: "incorrect" },
      acr: "eidas2",
    });
    // Alors le fournisseur de service "par défaut" a accès aux informations du scope "tous les scopes sauf phone" en provenance du FI "par défaut"
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const { sub, ...claims } = userinfo.body;
    assert.match(
      sub,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    assert.deepEqual(claims, {
      uid: "1",
      given_name: "John",
      usual_name: "Doe",
      email: "test@fia1.fr",
      siren: "219200235",
      siret: COMMUNE_DE_CLAMART_SIRET,
      organizational_unit: "comptabilite",
      belonging_population: "agent",
      "chorusdt:matricule": "USER_AGC",
      "chorusdt:societe": "CHT",
      idp_id: identityProviders.mock_idp1.uid,
      idp_acr: "eidas2",
      custom: { email_verified: false, phone_number_verified: false },
      roles: ["agent_public", "agent_public_territorial"],
      organization_label: "Commune de clamart - Mairie",
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-identite-personnalisee.feature#L49-L57
  it("Connexion d'un usager - mauvais format de siret avec siret par défaut", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      scope: `${MOCK_SP_QUERY.scope} siret`,
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand j'utilise un compte usager avec siret incorrect
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: { siret: "incorrect" },
    });
    // Alors le siret transmis au fournisseur de service est le suivant "81801912700021"
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(userinfo.body.siret, "81801912700021");
  });
});
