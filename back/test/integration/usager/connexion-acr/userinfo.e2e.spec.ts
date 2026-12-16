import { MOCK_SP_QUERY, Scenario } from "#testing";
import { describe } from "node:test";

describe("Niveau de sécurité du FI transmis au FS", () => {
  Scenario("le FS reçoit en idp_acr l'acr que le FI renvoie", ({ I }) => {
    I.amOnServiceProvider({ scope: `${MOCK_SP_QUERY.scope} idp_acr` });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@moncomptepro.fr");
    I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({ acr: "eidas2" });
    I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
    I.fetch("/api/v2/userinfo", {
      headers: { authorization: "Bearer <access_token>" },
    });
    I.seeResponse({ status: 200, body: { idp_acr: "eidas2" } });
  });
});
