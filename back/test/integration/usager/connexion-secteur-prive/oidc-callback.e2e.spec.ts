import { defaultContactReport, mailto, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Usager du secteur privé", () => {
  Scenario(
    "un usager d'une organisation privée voit l'erreur Y500015 sur un FS public",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("albus.dumbledore@example.com");
      I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({
        acr: "eidas1",
        account: { siret: "41816609600069" },
      });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.see("code erreur : Y500015");
      I.see(
        `message erreur : "The user's roles are: []; the user is linked to the non-public organization: Octo-technology (SIRET: 41816609600069)"`,
      );
      I.seeElement({ role: "heading", name: "Email non autorisé" });
      it("affiche le lien vers le support", () => {
        const link = mailto(
          I.grabAttributeFrom(
            { role: "link", name: "Signaler l’erreur" },
            "href",
          ),
        );
        const report = defaultContactReport(link.body);
        assert.match(report.code, /^Y500015 \(\w+Exception\)$/);
        assert.deepEqual(
          {
            idpName: report.idpName,
            spName: report.spName,
            subject: link.subject,
            to: link.to,
          },
          {
            idpName: "moncomptepro",
            spName: "FSA - FSA1-LOW",
            subject: `Signaler l’erreur ${report.code} sur ProConnect`,
            to: "support+federation@proconnect.gouv.fr",
          },
        );
      });
    },
  );
});
