import { identityProviders } from "#seed/identity-providers";
import { COMMUNE_DE_CLAMART_SIRET, Scenario, Sub } from "#testing";
import { pick } from "lodash";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const ACCOUNT = {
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
};

const CLAIMS = {
  uid: "1",
  given_name: "John",
  usual_name: "Doe",
  email: "test@fia1.fr",
  siren: "219200235",
  siret: COMMUNE_DE_CLAMART_SIRET,
  organizational_unit: "comptabilite",
  belonging_population: "agent",
  phone_number: "+49 000 000000",
  "chorusdt:matricule": "USER_AGC",
  "chorusdt:societe": "CHT",
  idp_id: identityProviders.mock_idp1.uid,
  idp_acr: "eidas2",
  custom: { email_verified: false, phone_number_verified: false },
  roles: ["agent_public", "agent_public_territorial"],
  organization_label: "Commune de clamart - Mairie",
};

const REQUIRED = ["uid", "given_name", "usual_name", "email"];

describe("Scopes demandés par le FS", () => {
  for (const [scope, claims] of [
    [
      "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt idp_id idp_acr custom roles organization_label",
      Object.keys(CLAIMS),
    ],
    ["openid uid given_name usual_name email", REQUIRED],
    [
      "openid uid given_name usual_name email siren siret",
      [...REQUIRED, "siren", "siret"],
    ],
    [
      "openid uid given_name usual_name email organizational_unit phone",
      [...REQUIRED, "organizational_unit", "phone_number"],
    ],
    [
      "openid uid given_name usual_name email belonging_population",
      [...REQUIRED, "belonging_population"],
    ],
    ["openid uid given_name usual_name email idp_id", [...REQUIRED, "idp_id"]],
    [
      "openid uid given_name usual_name email idp_acr",
      [...REQUIRED, "idp_acr"],
    ],
    ["openid email", ["email"]],
    ["openid chorusdt", ["chorusdt:matricule", "chorusdt:societe"]],
    ["openid", []],
    ["openid email inconnu", ["email"]],
  ] as const)
    Scenario(
      `le scope "${scope}" donne au FS les seuls claims ${JSON.stringify(claims)} et un sub`,
      { bench: (bench) => bench.withIdentityProviderAccount(ACCOUNT) },
      ({ I }) => {
        I.amOnServiceProvider({ scope });
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("test@fia1.fr");
        I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
        I.signInAtIdentityProvider({ acr: "eidas2" });
        I.seeResponse({
          status: 200,
          body: { access_token: "<access_token>" },
        });
        I.fetch("/api/v2/userinfo", {
          headers: { authorization: "Bearer <access_token>" },
        });
        I.seeResponse({ status: 200 });
        it("renvoie ces seuls claims et un sub valide", () => {
          const { sub, ...received } = I.response.body;
          assert.ok(Sub.isValid(sub));
          assert.deepEqual(received, pick(CLAIMS, claims));
        });
      },
    );
});
