import { Scenario } from "#testing";
import { describe } from "node:test";

describe("FS qui limite les domaines e-mail", () => {
  Scenario(
    "une session ouverte avec un e-mail non autorisé mène à la page d'erreur Y500025 chez le FS restreint",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@example.com");
      I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200 });

      I.amOnServiceProvider(
        { scope: "openid uid given_name usual_name email" },
        "mock_sp3",
      );
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.follow("/api/v2/interaction/<second_uid>/verify");
      I.seeElement({ role: "heading", name: "Email non autorisé" });
      I.see("code erreur : Y500025");
    },
  );
});
