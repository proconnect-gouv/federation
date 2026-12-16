import { COMMUNE_DE_CLAMART_SIRET, Scenario, Sub } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/userinfo", () => {
  Scenario(
    "renvoie les claims de l'usager au porteur de l'access_token",
    {
      bench: (bench) =>
        bench.withIdentityProviderAccount({
          given_name: "John",
          siret: COMMUNE_DE_CLAMART_SIRET,
          usual_name: "Doe",
        }),
    },
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        method: "POST",
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
      it("ne renvoie que ces claims et un sub valide", () => {
        const { sub, ...claims } = I.response.body;
        assert.ok(Sub.isValid(sub));
        assert.deepEqual(claims, {
          email: "test@fia1.fr",
          given_name: "John",
          usual_name: "Doe",
        });
      });
    },
  );
});
