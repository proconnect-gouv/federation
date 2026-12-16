import { identityProviders } from "#seed/identity-providers";
import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const integ01IdentityProvider = (name: string, title: string, alg: string) => {
  const url = `https://${name}.integ01.dev-agentconnect.fr`;
  return {
    ...identityProviders.mock_idp1,
    discoveryUrl: `${url}/.well-known/openid-configuration`,
    id_token_signed_response_alg: alg,
    name,
    title,
    uid: name,
    url,
  };
};

const SCOPE =
  "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt idp_id idp_acr custom roles organization_label";

describe("Usager multi FI", () => {
  for (const [idp, titles] of [
    [
      integ01IdentityProvider("fia1v2", "Identity Provider 1 - HS256", "HS256"),
      [
        "Identity Provider 1 - eIDAS faible - ES256",
        "Identity Provider 1 - HS256",
        "Identity Provider 2 - eIDAS faible - RS256",
        "Autre (via ProConnect Identité)",
      ],
    ],
    [
      integ01IdentityProvider("fia2v2", "Identity Provider 2 - ES256", "ES256"),
      [
        "Identity Provider 1 - eIDAS faible - ES256",
        "Identity Provider 2 - eIDAS faible - RS256",
        "Identity Provider 2 - ES256",
        "Autre (via ProConnect Identité)",
      ],
    ],
  ] as const) {
    Scenario(
      `l'usager qui choisit ${idp.title} est connecté au FS par ce FI`,
      { bench: (bench) => bench.withIdentityProvider(idp) },
      ({ I }) => {
        I.amOnServiceProvider({ scope: SCOPE });
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("test@polyfi.fr");
        I.follow("/api/v2/identity-provider-selection");
        I.seeResponse({ status: 200 });
        it("propose les FI du domaine dans l'ordre, Autre en dernier", () => {
          assert.deepEqual(I.grabTextFromAll({ role: "radio" }), titles);
        });
        I.checkOption(idp.title);
        I.click("Continuer");
        I.follow(`${idp.url}/authorize`);
        I.signInAtIdentityProvider({ acr: "eidas1" });
        I.seeResponse({
          status: 200,
          body: { access_token: "<access_token>" },
        });
        I.fetch("/api/v2/userinfo", {
          headers: { authorization: "Bearer <access_token>" },
        });
        I.seeResponse({ status: 200, body: { idp_id: idp.uid } });
      },
    );
  }
});
