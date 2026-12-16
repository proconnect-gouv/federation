import { Scenario } from "#testing";
import { describe } from "node:test";

describe("FS qui limite les domaines e-mail", () => {
  Scenario(
    "un e-mail d'un domaine non autorisé mène à la page d'erreur Y500025",
    ({ I }) => {
      I.amOnServiceProvider(
        { scope: "openid uid given_name usual_name email" },
        "mock_sp3",
      );
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@example.com");
      I.seeElement({ role: "heading", name: "Email non autorisé" });
      I.see("code erreur : Y500025");
    },
  );
});
