import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Session absente", () => {
  Scenario(
    "recharger la page interaction sans cookie de session affiche l'erreur session-not-found",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.seeElement({ role: "button", name: "Continuer" });
      I.clearCookie();
      I.fetch("/api/v2/interaction/<uid>", {});
      I.see("code erreur : oidc-provider-error:session-not-found");
    },
  );
});
