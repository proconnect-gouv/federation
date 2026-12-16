import { cookieValue, idpEndSession, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const FI_END_SESSION = {
  endpoint: "https://fia1-low.docker.dev-franceconnect.fr/session/end",
  idTokenHintIssuer: "https://fia1-low.docker.dev-franceconnect.fr",
  postLogoutRedirectUri:
    "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
};

describe("Déconnexion d'un usager", () => {
  Scenario(
    "l'usager déconnecté revient au FS, perd son cookie et la déconnexion est journalisée",
    ({ I, bench }) => {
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
      I.clickLogout();
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/session/end");
      it("envoie au FI son jeton et le retour vers ProConnect", () => {
        assert.deepEqual(idpEndSession(I.url), FI_END_SESSION);
      });
      I.logoutAtIdentityProvider();
      I.follow("/api/v2/session/end", { from_idp: "true" });
      I.confirmLogout();
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/");
      it("supprime le cookie pc_session_id et journalise la déconnexion", () => {
        assert.deepEqual(
          {
            cookie: cookieValue(bench.agent, "pc_session_id"),
            spLogout: !!bench.lastEvent("SP_REQUESTED_LOGOUT"),
            idpLogout: !!bench.lastEvent("FC_REQUESTED_LOGOUT_FROM_IDP"),
            terminated: !!bench.lastEvent("FC_SESSION_TERMINATED"),
          },
          {
            cookie: undefined,
            spLogout: true,
            idpLogout: true,
            terminated: true,
          },
        );
      });
    },
  );

  Scenario(
    "sans post_logout_redirect_uri l'usager déconnecté voit la page de déconnexion",
    ({ I, bench }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({
        status: 200,
        body: { access_token: "<access_token>", id_token: "<id_token>" },
      });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
      I.fetch("/api/v2/session/end?id_token_hint=<id_token>", {});
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/session/end");
      it("envoie au FI son jeton et le retour vers ProConnect", () => {
        assert.deepEqual(idpEndSession(I.url), FI_END_SESSION);
      });
      I.logoutAtIdentityProvider();
      I.follow("/api/v2/session/end", { from_idp: "true" });
      I.confirmLogout();
      I.follow("/api/v2/session/end/success");
      I.see("Vous êtes bien déconnecté, vous pouvez fermer votre navigateur.");
      it("journalise la déconnexion", () => {
        assert.deepEqual(
          {
            spLogout: !!bench.lastEvent("SP_REQUESTED_LOGOUT"),
            idpLogout: !!bench.lastEvent("FC_REQUESTED_LOGOUT_FROM_IDP"),
            terminated: !!bench.lastEvent("FC_SESSION_TERMINATED"),
          },
          { spLogout: true, idpLogout: true, terminated: true },
        );
      });
    },
  );
});
