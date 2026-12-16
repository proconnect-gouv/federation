import { dataAttribute, essentialAcr, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Vérification de l'e-mail", () => {
  Scenario(
    "un second FS exigeant le même acr réutilise la session dont l'e-mail a été vérifié",
    ({ I }) => {
      I.amOnServiceProvider({ claims: essentialAcr("eidas1-mfa") });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("pc@fia2.fr");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({ acr: "eidas1" });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/verify-email");
      I.seeResponse({ status: 200 });
      I.see("Vérifiez les emails envoyés à pc@fia2.fr.");
      I.seeElement({ role: "button", name: "Recevoir un nouveau code" });
      it("ne permet le renvoi que plus tard", () => {
        assert.ok(
          Date.parse(dataAttribute(I.response.text, "countdown-end-date")) >
            Date.now(),
        );
      });
      I.seeInEmail(
        "pc@fia2.fr",
        { name: "Code de connexion à usage unique" },
        "<otp>",
      );
      I.fillField("Code de confirmation", "<otp>");
      I.click("Continuer");
      I.returnToServiceProvider();
      I.seeIdTokenContains({ acr: "eidas1-mfa" });

      I.amOnServiceProvider({ claims: essentialAcr("eidas1-mfa") }, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.returnToServiceProvider();
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
    },
  );
});
