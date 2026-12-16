import { COMMUNE_DE_CLAMART_SIRET, jwtPayload, Scenario, Sub } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Organisation de l'usager", () => {
  Scenario(
    "sans récupération des données d'organisation, le FS reçoit le rôle agent_public",
    {
      bench: (bench) =>
        bench
          .withConfig({
            ApiEntreprise: { featureFetchOrganizationData: false },
          })
          .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET }),
    },
    ({ I }) => {
      I.amOnServiceProvider({
        scope: "openid email siret roles organization_label",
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
      I.seeResponse({ status: 200 });
      it("renvoie ces seuls claims et un sub valide", () => {
        const { sub, ...claims } = I.response.body;
        assert.ok(Sub.isValid(sub));
        assert.deepEqual(claims, {
          email: "test@fia1.fr",
          roles: ["agent_public"],
          siret: COMMUNE_DE_CLAMART_SIRET,
        });
      });
    },
  );

  Scenario(
    "un établissement illisible pour API Entreprise donne des rôles vides au FS privé",
    {
      bench: (bench) =>
        bench
          .withApiEntreprise({
            [COMMUNE_DE_CLAMART_SIRET]: Response.json({ data: {} }),
          })
          .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET }),
    },
    ({ I }) => {
      I.amOnServiceProvider(
        { scope: "openid email siret roles organization_label" },
        "mock_sp2",
      );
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
      it("renvoie ces seuls claims, rôles vides, et un sub valide", () => {
        const { aud, exp, iat, iss, sub, ...claims } = jwtPayload(
          I.response.text,
        );
        assert.ok(Sub.isValid(sub));
        assert.deepEqual(claims, {
          email: "test@fia1.fr",
          roles: [],
          siret: COMMUNE_DE_CLAMART_SIRET,
        });
      });
    },
  );
});
