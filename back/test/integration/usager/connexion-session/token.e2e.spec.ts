import { Scenario, tokenRequest } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Session pendant l'échange du code", () => {
  Scenario(
    "le navigateur garde le cookie de session jusqu'au retour au FS",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200 });
      I.seeCookie("pc_session_id");
    },
  );

  Scenario(
    "l'échange du code journalise SP_REQUESTED_FC_TOKEN tant que la session est dans Redis",
    ({ I, bench }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      it("journalise SP_REQUESTED_FC_TOKEN", () => {
        assert.ok(bench.lastEvent("SP_REQUESTED_FC_TOKEN"));
      });
    },
  );

  Scenario(
    "token et userinfo répondent sans journaliser une fois la session sortie de Redis",
    ({ I, bench, redis }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({ acr: "eidas1" });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/authorize/<uid>");
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
        code: "<code>",
      });
      it("la session quitte Redis", async () => {
        await redis.del(...(await redis.keys("FCA-LOW-SESS:*")));
      });
      I.fetch("/api/v2/token", {
        method: "POST",
        body: new URLSearchParams({ ...tokenRequest, code: "<code>" }),
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
      it("ne journalise ni le token ni le userinfo", () => {
        assert.deepEqual(
          {
            token: bench.lastEvent("SP_REQUESTED_FC_TOKEN"),
            userinfo: bench.lastEvent("SP_REQUESTED_FC_USERINFO"),
          },
          { token: undefined, userinfo: undefined },
        );
      });
    },
  );
});
