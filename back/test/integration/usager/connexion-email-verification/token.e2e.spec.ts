import { essentialAcr, Scenario } from "#testing";
import { describe } from "node:test";

describe("Vérification de l'e-mail", () => {
  Scenario(
    "le bon code reçu par e-mail élève l'acr à eidas1-mfa et ajoute mail à l'amr du FI",
    ({ I }) => {
      I.amOnServiceProvider({
        claims: {
          id_token: {
            ...essentialAcr("eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3")
              .id_token,
            amr: { essential: true },
          },
        },
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("pc@fia2.fr");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize", {
        acr_values: null,
        claims: { id_token: { amr: null, acr: null } },
      });
      I.authenticateAtIdentityProvider({ acr: "eidas1", amr: ["pwd"] });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/verify-email");
      I.seeResponse({ status: 200 });
      I.seeInEmail(
        "pc@fia2.fr",
        { name: "Code de connexion à usage unique" },
        "<otp>",
      );
      I.fillField("Code de confirmation", "<otp>");
      I.click("Continuer");
      I.returnToServiceProvider();
      I.seeIdTokenContains({ acr: "eidas1-mfa", amr: ["pwd", "mail"] });
    },
  );
});
