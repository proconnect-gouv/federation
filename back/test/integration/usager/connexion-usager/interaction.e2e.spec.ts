import { dataAttribute, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Adresse e-mail mal orthographiée", () => {
  Scenario(
    "un domaine mal orthographié sans suggestion renvoie à la page interaction avec l'erreur",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@gendramerie.gouv.fr");
      I.follow("/api/v2/interaction/<uid>");
      I.seeElement({ role: "button", name: "Continuer" });
      I.see("Adresse e-mail invalide.");
    },
  );

  Scenario(
    "un domaine mal orthographié garde l'adresse saisie dans le champ e-mail",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@gendramerie.interieur.gouv.fr");
      I.follow("/api/v2/interaction/<uid>");
      I.seeElement({ role: "button", name: "Continuer" });
      I.see("Adresse e-mail invalide.");
      it("donne au script de la page l'e-mail saisi pour pré-remplir le champ", () => {
        assert.equal(
          dataAttribute(I.response.text, "login-hint"),
          "test@gendramerie.interieur.gouv.fr",
        );
      });
    },
  );
});
