import { identityProviders } from "#seed/identity-providers";
import { type Actor, idpEndSession, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

function logOut(I: Actor) {
  I.clickLogout();
  I.follow("https://moncomptepro.docker.dev-franceconnect.fr/session/end", {
    post_logout_redirect_uri:
      "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
  });
  it("donne à moncomptepro le jeton qu'il a émis", () => {
    assert.equal(
      idpEndSession(I.url).idTokenHintIssuer,
      "https://moncomptepro.docker.dev-franceconnect.fr",
    );
  });
  I.logoutAtIdentityProvider();
  I.follow("/api/v2/session/end", { from_idp: "true" });
  I.confirmLogout();
  I.follow("https://fsa1-low.docker.dev-franceconnect.fr/");
}

describe("Réconciliation des comptes ProConnect Identité", () => {
  Scenario(
    "un compte ProConnect Identité repris par un autre FI garde le sub transmis au FS",
    ({ I, bench }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("albus@example.com");
      I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        acr: "eidas1",
        account: { sub: "2balbus4ever" },
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200, body: { sub: "<sub>" } });
      logOut(I);

      it("le second FI prend le domaine example.com", async () => {
        await bench.updateIdentityProvider(identityProviders.mock_idp2.uid, {
          $addToSet: { attachedEmailDomains: "example.com" },
        });
      });
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.continueWithEmail("albus@example.com");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        acr: "eidas1",
        account: { sub: "1more4albus" },
      });
      I.seeResponse({
        status: 200,
        body: { access_token: "<second_access_token>" },
      });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <second_access_token>" },
      });
      I.seeResponse({ status: 200, body: { sub: "<sub>" } });
    },
  );

  Scenario("la réconciliation ignore la casse de l'email", ({ I }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("minerva@example.com");
    I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({
      acr: "eidas1",
      account: { sub: "minerva-mcp-sub" },
    });
    I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
    I.fetch("/api/v2/userinfo", {
      headers: { authorization: "Bearer <access_token>" },
    });
    I.seeResponse({ status: 200, body: { sub: "<sub>" } });
    logOut(I);

    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<second_uid>");
    I.continueWithEmail("minerva@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({
      acr: "eidas1",
      account: { email: "MINERVA@example.com", sub: "minerva-fia1-sub" },
    });
    I.seeResponse({
      status: 200,
      body: { access_token: "<second_access_token>" },
    });
    I.fetch("/api/v2/userinfo", {
      headers: { authorization: "Bearer <second_access_token>" },
    });
    I.seeResponse({ status: 200, body: { sub: "<sub>" } });
  });
});
