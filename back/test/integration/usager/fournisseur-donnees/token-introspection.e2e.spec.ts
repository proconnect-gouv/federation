import {
  introspectionClaims,
  MOCK_SP_QUERY,
  Scenario,
  tokenIntrospectionRequest,
  tokenRequest,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Fournisseur de données", () => {
  Scenario(
    "le fournisseur de données reçoit un access_token actif avec le sub et le scope groups du FS",
    ({ I }) => {
      I.amOnServiceProvider({
        scope: "openid uid given_name usual_name email groups",
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200, body: { sub: "<sub>" } });
      I.fetch("/api/v2/token/introspection", {
        method: "POST",
        headers: { accept: "application/token-introspection+jwt" },
        body: new URLSearchParams({
          ...tokenIntrospectionRequest,
          token: "<access_token>",
        }),
      });
      it("le jeton d'introspection décrit l'access_token", () => {
        const { exp, iat, iss, token_type, ...claims } = introspectionClaims(
          I.response.text,
        );
        const now = Math.round(Date.now() / 1000);
        assert.deepEqual(claims, {
          active: true,
          client_id: MOCK_SP_QUERY.client_id,
          scope: "openid uid given_name usual_name email groups",
          sub: I.grab("sub"),
        });
        assert.ok(typeof iss === "string" && iss !== "");
        assert.ok(typeof token_type === "string" && token_type !== "");
        assert.ok(typeof iat === "number" && iat <= now);
        assert.ok(typeof exp === "number" && exp > now);
      });
    },
  );

  Scenario(
    "le fournisseur de données reçoit un access_token révoqué comme inactif",
    ({ I }) => {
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
      I.fetch("/api/v2/token/introspection", {
        method: "POST",
        headers: { accept: "application/token-introspection+jwt" },
        body: new URLSearchParams({
          ...tokenIntrospectionRequest,
          token: "<access_token>",
        }),
      });
      it("le jeton d'introspection est inactif", () => {
        assert.deepEqual(introspectionClaims(I.response.text), {
          active: false,
        });
      });
    },
  );
});
