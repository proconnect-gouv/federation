import { identityProviders } from "#seed/identity-providers";
import {
  COMMUNE_DE_CLAMART_SIRET,
  MOCK_SP_QUERY,
  Scenario,
  Sub,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Identité transmise au FS", () => {
  Scenario(
    "un phone_number au mauvais format n'est pas transmis, les autres claims le sont",
    {
      bench: (bench) =>
        bench.withIdentityProviderAccount({
          belonging_population: "agent",
          "chorusdt:matricule": "USER_AGC",
          "chorusdt:societe": "CHT",
          given_name: "John",
          organizational_unit: "comptabilite",
          phone_number: "+49 000 000000",
          siren: "219200235",
          siret: COMMUNE_DE_CLAMART_SIRET,
          uid: "1",
          usual_name: "Doe",
          email_verified: false,
          phone_number_verified: false,
        }),
    },
    ({ I }) => {
      I.amOnServiceProvider({
        scope:
          "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt idp_id idp_acr custom roles organization_label",
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        account: { phone_number: "incorrect" },
        acr: "eidas2",
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
      it("renvoie tous les claims sauf phone_number, et un sub valide", () => {
        const { sub, ...claims } = I.response.body;
        assert.ok(Sub.isValid(sub));
        assert.deepEqual(claims, {
          uid: "1",
          given_name: "John",
          usual_name: "Doe",
          email: "test@fia1.fr",
          siren: "219200235",
          siret: COMMUNE_DE_CLAMART_SIRET,
          organizational_unit: "comptabilite",
          belonging_population: "agent",
          "chorusdt:matricule": "USER_AGC",
          "chorusdt:societe": "CHT",
          idp_id: identityProviders.mock_idp1.uid,
          idp_acr: "eidas2",
          custom: { email_verified: false, phone_number_verified: false },
          roles: ["agent_public", "agent_public_territorial"],
          organization_label: "Commune de clamart - Mairie",
        });
      });
    },
  );

  Scenario(
    "un siret au mauvais format est remplacé par le siret par défaut du FI",
    ({ I }) => {
      I.amOnServiceProvider({ scope: `${MOCK_SP_QUERY.scope} siret` });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({
        account: { siret: "incorrect" },
        acr: "eidas1",
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200, body: { siret: "81801912700021" } });
    },
  );
});
