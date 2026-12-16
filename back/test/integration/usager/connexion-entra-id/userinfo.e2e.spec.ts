import { identityProviders } from "#seed/identity-providers";
import {
  COMMUNE_DE_CLAMART_SIRET,
  MOCK_SP_QUERY,
  Scenario,
  Sub,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const entraId = {
  ...identityProviders.mock_idp1,
  attachedEmailDomains: ["entra-id.fr"],
  clientID: "myclientidforentraid",
  discoveryUrl:
    "https://entra-id.docker.dev-franceconnect.fr/.well-known/openid-configuration",
  isEntraID: true,
  name: "entra-id",
  title: "Microsoft Entra ID",
  uid: "entra-id",
  url: "https://entra-id.docker.dev-franceconnect.fr",
};

describe("FI Entra ID", () => {
  for (const [acr, acrs, idp_acr] of [
    ["eidas1", ["c2", "other"], "eidas2"],
    ["eidas1", ["c3", "other-value", "something-else"], "eidas3"],
    ["eidas1", ["c4", "other"], "eidas1-mfa"],
    ["eidas1", ["c1", "c4"], "eidas1-mfa"],
    ["eidas2", ["p1"], "eidas2"],
  ] as const) {
    Scenario(
      `le FI Entra ID renvoie acr ${acr} et acrs ${acrs.join(" ")} : le FS reçoit idp_acr ${idp_acr}`,
      { bench: (bench) => bench.withIdentityProvider(entraId) },
      ({ I }) => {
        I.amOnServiceProvider({ scope: `${MOCK_SP_QUERY.scope} idp_acr` });
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("test@entra-id.fr");
        I.follow("https://entra-id.docker.dev-franceconnect.fr/authorize");
        I.signInAtIdentityProvider({ acr, idTokenClaims: { acrs } });
        I.seeResponse({
          status: 200,
          body: { access_token: "<access_token>" },
        });
        I.fetch("/api/v2/userinfo", {
          headers: { authorization: "Bearer <access_token>" },
        });
        I.seeResponse({ status: 200, body: { idp_acr } });
      },
    );
  }

  Scenario(
    "un claim absent du userinfo Entra ID est repris de l'id_token sans écraser ceux du userinfo",
    {
      bench: (bench) =>
        bench.withIdentityProvider(entraId).withIdentityProviderAccount({
          given_name: "Angela",
          siret: COMMUNE_DE_CLAMART_SIRET,
          usual_name: undefined,
        }),
    },
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@entra-id.fr");
      I.follow("https://entra-id.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        acr: "eidas1",
        idTokenClaims: { given_name: "Claire", usual_name: "DUBOIS-ENTRA" },
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
      it("renvoie le given_name du userinfo et le usual_name de l'id_token", () => {
        const { sub, ...claims } = I.response.body;
        assert.ok(Sub.isValid(sub));
        assert.deepEqual(claims, {
          email: "test@entra-id.fr",
          given_name: "Angela",
          usual_name: "DUBOIS-ENTRA",
        });
      });
    },
  );
});
