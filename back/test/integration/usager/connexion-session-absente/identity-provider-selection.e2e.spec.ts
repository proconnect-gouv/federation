import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Session absente", () => {
  Scenario(
    "la page de choix du FI sans cookie de session affiche l'erreur session-not-found",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@polyfi.fr");
      I.clearCookie();
      I.follow("/api/v2/identity-provider-selection");
      I.see("code erreur : oidc-provider-error:session-not-found");
    },
  );
});
