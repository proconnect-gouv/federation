import { COMMUNE_DE_CLAMART_SIRET, Scenario, Sub } from "#testing";
import { MaireClamart } from "@proconnect-gouv/proconnect.api_entreprise/testing/seed/v3-insee-sirene-etablissements-siret";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Organisation de l'usager", () => {
  Scenario(
    "le FS reçoit l'organisation qu'API Entreprise connaît pour le siret de l'usager",
    {
      bench: (bench) =>
        bench
          .withApiEntreprise({
            [COMMUNE_DE_CLAMART_SIRET]: Response.json({
              data: { ...MaireClamart, enseigne: "HOTEL DE VILLE" },
            }),
          })
          .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET }),
    },
    ({ I, fakeFetch }) => {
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
      I.seeResponse({
        status: 200,
        body: {
          email: "test@fia1.fr",
          organization_label: "Commune de clamart - Hotel de ville",
          roles: ["agent_public", "agent_public_territorial"],
          siret: COMMUNE_DE_CLAMART_SIRET,
        },
      });
      it("ne renvoie que ces claims et un sub valide", () => {
        const { sub, ...claims } = I.response.body;
        assert.ok(Sub.isValid(sub));
        assert.deepEqual(Object.keys(claims).sort(), [
          "email",
          "organization_label",
          "roles",
          "siret",
        ]);
      });
      it("interroge API Entreprise sur ce seul siret", () => {
        assert.deepEqual(
          fakeFetch.requests
            .map(({ url }) => new URL(url))
            .filter(({ pathname }) => pathname.startsWith("/v3/"))
            .map(({ pathname }) => pathname),
          [`/v3/insee/sirene/etablissements/${COMMUNE_DE_CLAMART_SIRET}`],
        );
      });
    },
  );
});
