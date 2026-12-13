import { identityProviders } from "#seed/identity-providers";
import { TestingBench, idpAuthorization } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const cerbere = {
  ...identityProviders.mock_idp1,
  attachedEmailDomains: ["developpement-durable.gouv.fr"],
  clientID: "myclientidforcerbere",
  discoveryUrl:
    "https://authentification.recette.din.developpement-durable.gouv.fr/.well-known/openid-configuration",
  endSessionURL:
    "https://authentification.recette.din.developpement-durable.gouv.fr/user/session/end",
  name: "cerbere",
  title: "Cerbère",
  uid: "cerbere",
  url: "https://authentification.recette.din.developpement-durable.gouv.fr",
};

describe("POST /api/v2/redirect-to-idp", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/e4ded3e79434b72d996d396126cc0830cc8da703/quality/cypress/integration/usager/connexion-usager.feature#L25-L34
    {
      email: "albus.dumbledore@example.com",
      idpDescription: "moncomptepro",
      idpOrigin: "https://moncomptepro.docker.dev-franceconnect.fr",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/e4ded3e79434b72d996d396126cc0830cc8da703/quality/cypress/integration/usager/connexion-usager.feature#L25-L35
    {
      email: "hades@developpement-durable.gouv.fr",
      idpDescription: "cerbere",
      idpOrigin:
        "https://authentification.recette.din.developpement-durable.gouv.fr",
    },
  ]) {
    it(`Connexion d'un usager - domaine email attaché ${row.idpDescription} (redirection vers FI seulement)`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .withIdentityProvider(cerbere)
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider();
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "<email>"
      // Quand je clique sur le bouton de connexion
      const identityProvider = await interaction.continueWithEmail(row.email);
      // Et je suis redirigé vers la page login du fournisseur d'identité "<idpDescription>"
      assert.equal(
        idpAuthorization(identityProvider.response.headers.location).origin,
        row.idpOrigin,
      );
    });
  }
});
