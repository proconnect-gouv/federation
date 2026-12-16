import { Scenario, tokenRequest } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Révocation d'un jeton", () => {
  Scenario("un access_token révoqué est refusé par userinfo", ({ I }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({ acr: "eidas1" });
    I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
    I.fetch("/api/v2/token/revocation", {
      method: "POST",
      body: new URLSearchParams({
        client_id: tokenRequest.client_id,
        client_secret: tokenRequest.client_secret,
        token: "<access_token>",
      }),
    });
    I.seeResponse({ status: 200 });
    I.fetch("/api/v2/userinfo", {
      headers: { authorization: "Bearer <access_token>" },
    });
    I.seeResponse({ status: 401 });
    it("demande un jeton Bearer", () => {
      assert.match(I.response.headers["www-authenticate"], /^Bearer /);
    });
  });
});
