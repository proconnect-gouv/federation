import {
  COMMUNE_DE_CLAMART_SIRET,
  jwtPayload,
  MOCK_SP_QUERY,
  Scenario,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Session par connexion", () => {
  Scenario(
    "le premier FS lit toujours l'organisation de sa connexion après une connexion du même compte depuis un autre navigateur",
    ({ I }) => {
      I.amOnServiceProvider({ scope: `${MOCK_SP_QUERY.scope} siret` });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        acr: "eidas1",
        account: { siret: COMMUNE_DE_CLAMART_SIRET },
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200, body: { siret: COMMUNE_DE_CLAMART_SIRET } });

      I.clearCookie();
      I.amOnServiceProvider(
        { scope: `${MOCK_SP_QUERY.scope} siret` },
        "mock_sp2",
      );
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        acr: "eidas1",
        account: { siret: "41816609600069" },
      });
      I.seeResponse({
        status: 200,
        body: { access_token: "<second_access_token>" },
      });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <second_access_token>" },
      });
      it("le second FS lit l'organisation privée", () => {
        assert.equal(jwtPayload(I.response.text).siret, "41816609600069");
      });

      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200, body: { siret: COMMUNE_DE_CLAMART_SIRET } });
    },
  );
});
