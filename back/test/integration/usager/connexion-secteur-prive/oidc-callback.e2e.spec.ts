import {
  TestingBench,
  defaultContactReport,
  errorPageCode,
  errorPageMessage,
  supportLink,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/oidc-callback", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-secteur-prive.feature#L3-L19
    { spName: "FSA - FSA1-LOW", idpName: "moncomptepro" },
  ]) {
    it(`Erreur "privé non autorisé" Y500015 (spName=${row.spName}, idpName=${row.idpName})`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Étant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider();
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "albus.dumbledore@example.com"
      // Et que je clique sur le bouton de connexion
      const identityProvider = await interaction.continueWithEmail(
        "albus.dumbledore@example.com",
      );
      // Et que j'utilise un compte usager d'une organisation privée
      // Quand je m'authentifie
      const { response } = await identityProvider.authenticate({
        account: { siret: "41816609600069" },
      });
      // Alors je suis redirigé vers la page erreur technique
      assert.ok(response.text.includes('data-testid="error-section"'));
      // Et le code d'erreur est "Y500015"
      assert.equal(errorPageCode(response.text), "Y500015");
      // Et le lien vers le support est affiché
      const link = supportLink(response.text);
      assert.equal(link?.to, "support+federation@proconnect.gouv.fr");
      // Et le message d'erreur est "The user's roles are: []; the user is linked to the non-public organization: Octo-technology (SIRET: 41816609600069)"
      assert.equal(
        errorPageMessage(response.text),
        "The user's roles are: []; the user is linked to the non-public organization: Octo-technology (SIRET: 41816609600069)",
      );
      // Et le lien est celui par défaut avec le fs "<spName>", le fi "<idpName>" et l'erreur "Y500015"
      const report = defaultContactReport(link?.body);
      assert.match(report.code, /^Y500015 \(\w+Exception\)$/);
      assert.equal(
        link?.subject,
        `Signaler l’erreur ${report.code} sur ProConnect`,
      );
      assert.equal(report.spName, row.spName);
      assert.equal(report.idpName, row.idpName);
    });
  }
});
