import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Avertissement FI RIE", () => {
  Scenario(
    "sans cross-device activé pour le FS, l'avertissement RIE n'offre pas d'autoriser depuis un poste sécurisé",
    ({ I }) => {
      I.amOnServiceProvider({}, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("xda@fi-rie.fr");
      I.follow("/api/v2/rie-idp-warning");
      I.seeResponse({ status: 200 });
      I.dontSee("Autoriser depuis un poste sécurisé");
    },
  );
});
