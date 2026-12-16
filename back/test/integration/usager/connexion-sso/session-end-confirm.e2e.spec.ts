import { idpEndSession, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Déconnexion d'une session partagée", () => {
  Scenario("se déconnecter d'un FS termine la session partagée", ({ I }) => {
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

    I.amOnServiceProvider({});
    I.clickLogout();
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/session/end", {
      post_logout_redirect_uri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
    it("donne au FI le jeton qu'il a émis", () => {
      assert.equal(
        idpEndSession(I.url).idTokenHintIssuer,
        "https://fia1-low.docker.dev-franceconnect.fr",
      );
    });
    I.logoutAtIdentityProvider();
    I.follow("/api/v2/session/end", { from_idp: "true" });
    I.confirmLogout();
    I.follow("https://fsa1-low.docker.dev-franceconnect.fr/");

    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<third_uid>");
    I.seeResponse({ status: 200 });
    I.seeElement({ role: "button", name: "Continuer" });
  });

  Scenario("un second FS se déconnecte sans repasser par le FI", ({ I }) => {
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

    I.amOnServiceProvider(
      { scope: "openid uid given_name usual_name email" },
      "mock_sp3",
    );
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

    I.amOnServiceProvider({});
    I.clickLogout();
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/session/end");
    I.logoutAtIdentityProvider();
    I.follow("/api/v2/session/end", { from_idp: "true" });
    I.confirmLogout();
    I.follow("https://fsa1-low.docker.dev-franceconnect.fr/");

    I.amOnServiceProvider(
      { scope: "openid uid given_name usual_name email" },
      "mock_sp3",
    );
    I.clickLogout();
    I.confirmLogout();
    I.follow("https://fsa3-low.docker.dev-franceconnect.fr/");

    I.amOnServiceProvider(
      {
        scope: "openid uid given_name usual_name email",
        claims: { id_token: { amr: undefined } },
      },
      "mock_sp3",
    );
    I.clickProConnect();
    I.follow("/api/v2/interaction/<third_uid>");
    I.seeResponse({ status: 200 });
    I.seeElement({ role: "button", name: "Continuer" });
  });
});
