import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Usager du secteur privé", () => {
  Scenario(
    "une session obtenue auprès d'un FS acceptant le privé ne connecte pas à un FS public, même en allant droit à la vérification",
    ({ I }) => {
      I.amOnServiceProvider({}, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("albus.dumbledore@example.com");
      I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        acr: "eidas1",
        account: { siret: "41816609600069" },
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });

      I.amOnServiceProvider({});
      I.clickProConnect();
      I.seeResponse({
        headers: { location: "/api/v2/interaction/<second_uid>" },
      });
      I.fetch("/api/v2/interaction/<second_uid>/verify");
      I.follow("/api/v2/interaction/<second_uid>");
      I.follow("/api/v2/interaction/<second_uid>/verify");
      I.see("code erreur : Y500015");
      I.seeElement({ role: "heading", name: "Email non autorisé" });
    },
  );
});
