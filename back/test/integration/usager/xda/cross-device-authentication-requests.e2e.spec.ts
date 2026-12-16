import { serviceProviders } from "#seed/service-providers";
import { Scenario, xdaRequestDates } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Authentification cross-device", () => {
  Scenario(
    "le poste RIE voit la demande cross-device depuis le bouton du FS",
    ({ I, session }) => {
      const rie = session("rie");
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("xda@fi-rie.fr");
      I.follow("/api/v2/rie-idp-warning");
      I.click("Autoriser depuis un poste sécurisé");
      I.follow("/api/v2/cross-device-authentication-flow/<flow_id>");
      I.seeResponse({ status: 200 });

      rie.amOnServiceProvider({
        redirect_uri: serviceProviders.mock_sp1.redirect_uris[1],
      });
      rie.clickProConnect();
      rie.follow("/api/v2/interaction/<rie_uid>");
      rie.continueWithEmail("xda@fi-rie.fr");
      rie.follow("/api/v2/rie-idp-warning");
      rie.click("Continuer ici");
      rie.follow("https://fia-rie-low.docker.dev-franceconnect.fr/authorize");
      rie.signInAtIdentityProvider({ acr: "eidas1" });
      rie.fetch("/api/v2/cross-device-authentication-requests");
      rie.seeResponse({ status: 200 });
      rie.seeNumberOfElements(
        { role: "heading", name: "Demande de connexion" },
        1,
      );
      it("donne au script de la page la date de la demande", () => {
        const dates = xdaRequestDates(rie.response.text);
        assert.equal(dates.length, 1);
        assert.ok(!Number.isNaN(Date.parse(dates[0])));
      });
    },
  );
});
