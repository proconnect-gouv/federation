import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Session absente", () => {
  Scenario(
    "revenir du FI sans cookie de session affiche l'erreur session-not-found",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.seeElement({ role: "button", name: "Continuer" });
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.clearCookie();
      I.authenticateAtIdentityProvider({ acr: "eidas1" });
      I.see("code erreur : oidc-provider-error:session-not-found");
    },
  );
});
