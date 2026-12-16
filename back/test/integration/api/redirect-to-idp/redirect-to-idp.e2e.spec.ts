import { Scenario } from "#testing";
import { describe } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  Scenario("refuse un jeton CSRF invalide", ({ I }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.seeElement({ role: "button", name: "Continuer" });
    I.fetch("/api/v2/redirect-to-idp", {
      method: "POST",
      body: new URLSearchParams({
        email: "test@fia1.fr",
        scope: "openid profile",
        acr_values: "eidas1",
        csrfToken:
          "3f42c6c16ef2f1fc63ae9f8ee85b476819e204c91cdb68f39be01ed3faec42f2",
      }),
    });
    I.seeResponse({
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    I.see("code erreur : Y470001");
  });
});
