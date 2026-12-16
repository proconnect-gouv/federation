import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Session à l'appel authorize", () => {
  Scenario(
    "une première connexion ouvre une session et journalise FC_AUTHORIZE_INITIATED",
    ({ I, bench }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.seeCookie("pc_session_id");
      it("journalise les identifiants de session", () => {
        const event = bench.lastEvent("FC_AUTHORIZE_INITIATED");
        assert.ok(event);
        assert.match(String(event.browsingSessionId ?? ""), /^.+$/);
        assert.match(String(event.sessionId ?? ""), /^.+$/);
      });
    },
  );

  Scenario(
    "un second FS en SSO garde le cookie et le browsingSessionId, et le sessionId de la première connexion jusqu'au userinfo",
    ({ I, bench }) => {
      let first: Record<string, unknown> | undefined;
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
      I.seeCookie("pc_session_id", "<session_cookie>");
      it("journalise SP_REQUESTED_FC_USERINFO", () => {
        first = bench.lastEvent("SP_REQUESTED_FC_USERINFO");
        assert.ok(first);
      });

      I.amOnServiceProvider({}, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.returnToServiceProvider();
      I.seeResponse({
        status: 200,
        body: { access_token: "<second_access_token>" },
      });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <second_access_token>" },
      });
      I.seeResponse({ status: 200 });
      I.seeCookie("pc_session_id", "<session_cookie>");
      it("garde le browsingSessionId et le sessionId", () => {
        const authorize = bench.lastEvent("FC_AUTHORIZE_INITIATED");
        const verified = bench.lastEvent("FC_VERIFIED");
        const userinfo = bench.lastEvent("SP_REQUESTED_FC_USERINFO");
        assert.ok(bench.lastEvent("FC_SSO_INITIATED"));
        assert.deepEqual(
          {
            authorize: [authorize?.browsingSessionId, authorize?.sessionId],
            verified: [verified?.browsingSessionId, verified?.sessionId],
            userinfo: [userinfo?.browsingSessionId, userinfo?.sessionId],
          },
          {
            authorize: [first?.browsingSessionId, first?.sessionId],
            verified: [first?.browsingSessionId, authorize?.sessionId],
            userinfo: [first?.browsingSessionId, authorize?.sessionId],
          },
        );
      });
    },
  );
});
