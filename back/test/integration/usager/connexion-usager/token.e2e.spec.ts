import { TestingBench, idpAuthorization } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L4-L15
    {
      email: "iknowthisemail@fia1.fr",
      idpDescription: "par défaut",
      idpOrigin: "https://fia1-low.docker.dev-franceconnect.fr",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L4-L16
    {
      email: "iknowthisemail@FIA1.fr",
      idpDescription: "par défaut",
      idpOrigin: "https://fia1-low.docker.dev-franceconnect.fr",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L4-L17
    {
      email: "iknowthisemail@fia2.fr",
      idpDescription: "second FI",
      idpOrigin: "https://fia2-low.docker.dev-franceconnect.fr",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L4-L22
    {
      email: "albus.dumbledore@example.com",
      idpDescription: "moncomptepro",
      idpOrigin: "https://moncomptepro.docker.dev-franceconnect.fr",
    },
  ]) {
    it(`Connexion d'un usager - domaine email attaché ${row.idpDescription} (email=${row.email})`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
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
      // Et je m'authentifie
      const signedIn = await identityProvider.authenticate();
      // Alors je suis connecté au fournisseur de service
      const token = await serviceProvider.token(signedIn.code);
      const userinfo = await serviceProvider.userinfo(token.body.access_token);
      assert.equal(token.status, 200);
      assert.equal(userinfo.status, 200);
    });
  }
});
