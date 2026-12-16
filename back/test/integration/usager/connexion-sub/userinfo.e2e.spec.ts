import type { IdentityProviderAccount } from "#mocks/oidc-client";
import { type Actor, idpEndSession, jwtPayload, Scenario, Sub } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const PROCONNECT_SUB = "d68cec59-ed65-48ab-bfbf-1ca65dd807f8";

function signIn(
  I: Actor,
  {
    account,
    email,
    idp,
    uid,
  }: {
    account?: IdentityProviderAccount;
    email: string;
    idp: string;
    uid: string;
  },
) {
  I.clickProConnect();
  I.follow(`/api/v2/interaction/<${uid}>`);
  I.seeResponse({ status: 200 });
  I.seeElement({ role: "button", name: "Continuer" });
  I.continueWithEmail(email);
  I.follow(`https://${idp}.docker.dev-franceconnect.fr/authorize`);
  I.signInAtIdentityProvider({ account, acr: "eidas1" });
  I.seeResponse({ status: 200, body: { access_token: `<${uid}_token>` } });
  I.fetch("/api/v2/userinfo", {
    headers: { authorization: `Bearer <${uid}_token>` },
  });
}

function logOut(I: Actor) {
  I.clickLogout();
  I.follow("https://fia1-low.docker.dev-franceconnect.fr/session/end");
  it("demande au FI de clore sa session", () => {
    assert.deepEqual(idpEndSession(I.url), {
      endpoint: "https://fia1-low.docker.dev-franceconnect.fr/session/end",
      idTokenHintIssuer: "https://fia1-low.docker.dev-franceconnect.fr",
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
  });
  I.logoutAtIdentityProvider();
  I.follow("/api/v2/session/end", { from_idp: "true" });
  I.confirmLogout();
  I.follow("https://fsa1-low.docker.dev-franceconnect.fr/");
}

describe("Sub transmis au FS", () => {
  Scenario("deux FS reçoivent le même sub pour la même identité", ({ I }) => {
    I.amOnServiceProvider({});
    signIn(I, { email: "test@fia1.fr", idp: "fia1-low", uid: "uid" });
    I.seeResponse({ status: 200, body: { sub: "<sub>" } });
    logOut(I);

    I.amOnServiceProvider({}, "mock_sp2");
    signIn(I, { email: "test@fia1.fr", idp: "fia1-low", uid: "second_uid" });
    I.seeResponse({ status: 200 });
    it("donne au second FS le même sub", () => {
      assert.equal(jwtPayload(I.response.text).sub, I.grab("sub"));
    });
  });

  Scenario(
    "un FS reçoit le même sub quand la même identité se reconnecte",
    ({ I }) => {
      I.amOnServiceProvider({});
      signIn(I, { email: "test@fia1.fr", idp: "fia1-low", uid: "uid" });
      I.seeResponse({ status: 200, body: { sub: "<sub>" } });
      logOut(I);

      I.amOnServiceProvider({});
      signIn(I, { email: "test@fia1.fr", idp: "fia1-low", uid: "second_uid" });
      I.seeResponse({ status: 200, body: { sub: "<sub>" } });
    },
  );

  Scenario(
    "le sub d'un FI ne retrouve pas le compte rattaché au même sub d'un autre FI",
    ({ I }) => {
      I.amOnServiceProvider({});
      signIn(I, {
        account: { sub: "s7Ht2K9pL5mN8vX3cR4wQ" },
        email: "test@fia1.fr",
        idp: "fia1-low",
        uid: "uid",
      });
      I.seeResponse({ status: 200 });
      it("donne un nouveau sub valide", () => {
        assert.ok(Sub.isValid(I.response.body.sub));
        assert.notEqual(I.response.body.sub, PROCONNECT_SUB);
      });
    },
  );

  Scenario(
    "deux identités de FI différents rattachées au même compte ProConnect donnent le même sub",
    ({ I }) => {
      I.amOnServiceProvider({});
      signIn(I, {
        account: {
          sub: "e3322382e75c0d0a8e95f80af703932bd3c38f940aa59ad08b1cb4900998578c",
        },
        email: "test@fia1.fr",
        idp: "fia1-low",
        uid: "uid",
      });
      I.seeResponse({ status: 200, body: { sub: PROCONNECT_SUB } });
      logOut(I);

      I.amOnServiceProvider({});
      signIn(I, {
        account: { sub: "s7Ht2K9pL5mN8vX3cR4wQ" },
        email: "test@fia2.fr",
        idp: "fia2-low",
        uid: "second_uid",
      });
      I.seeResponse({ status: 200, body: { sub: PROCONNECT_SUB } });
    },
  );
});
