import { essentialAcr, Scenario } from "#testing";
import { describe } from "node:test";

describe("Vérification de l'e-mail", () => {
  Scenario(
    "la vérification de l'e-mail d'un attaquant ne vaut pas pour un autre compte connecté dans la même session",
    ({ I }) => {
      I.amOnServiceProvider({ claims: essentialAcr("eidas1-mfa") });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("pc+attaquant@fia2.fr");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({
        account: { email: "pc+attaquant@fia2.fr" },
        acr: "eidas1",
      });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/verify-email");
      I.seeResponse({ status: 200 });
      I.see("Vérifiez les emails envoyés à pc+attaquant@fia2.fr.");
      I.seeInEmail(
        "pc+attaquant@fia2.fr",
        { name: "Code de connexion à usage unique" },
        "<otp>",
      );
      I.fillField("Code de confirmation", "<otp>");
      I.click("Continuer");
      I.seeResponse({
        status: 302,
        headers: { location: "/api/v2/interaction/<uid>/verify" },
      });
      I.fetch("/api/v2/interaction/<uid>");
      I.continueWithEmail("pc+victime@fia2.fr");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({
        account: { email: "pc+victime@fia2.fr" },
        acr: "eidas1",
      });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/verify-email");
      I.seeResponse({ status: 200 });
      I.see("Vérifiez les emails envoyés à pc+victime@fia2.fr.");
    },
  );
});
