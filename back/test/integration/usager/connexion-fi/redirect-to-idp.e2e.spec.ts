import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { MOCK_SP_QUERY, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Redirection vers le FI", () => {
  Scenario("le FI reçoit l'id et le nom du FS", ({ I, bench }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      sp_id: serviceProviders.mock_sp1.key,
      sp_name: serviceProviders.mock_sp1.name,
    });
    it("journalise le FI choisi", () => {
      assert.equal(
        bench.lastEvent("IDP_CHOSEN")?.idpLabel,
        identityProviders.mock_idp1.title,
      );
    });
  });

  Scenario(
    "un FI désactivé affiche Accès indisponible et le FS reçoit une erreur",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia3.fr");
      I.seeResponse({ status: 400 });
      I.see("code erreur : Y020017");
      I.see("Accès indisponible");
      I.click("Réessayer de vous connecter");
      I.follow("/api/v2/authorize/<uid>");
      I.follow(MOCK_SP_QUERY.redirect_uri, {
        error: "server_error",
        error_description:
          "authentication aborted due to a technical error on the authorization server",
      });
    },
  );

  Scenario(
    "un domaine sans FI, sans FI par défaut, affiche Accès impossible",
    { bench: (bench) => bench.withConfig({ App: { defaultIdpId: "" } }) },
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@unknown.fr");
      I.see("code erreur : Y500001");
      I.seeElement({ role: "heading", name: "Accès impossible" });
      I.see("Accès impossible");
    },
  );
});
