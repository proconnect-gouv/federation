import { Scenario } from "#testing";
import { describe } from "node:test";

describe("FI en erreur", () => {
  Scenario(
    "l'usager qui choisit un FI disparu voit l'erreur de FI introuvable",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@polyfi.fr");
      I.follow("/api/v2/identity-provider-selection");
      I.click("Continuer", { identityProviderUid: "fi-disparu" });
      I.seeResponse({ status: 500 });
      I.see("code erreur : Y020019");
    },
  );
});
