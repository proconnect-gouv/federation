import { MOCK_SP_QUERY, Scenario } from "#testing";
import { describe } from "node:test";

describe("Siret de l'usager", () => {
  Scenario(
    "un FI qui ne fournit pas de siret donne au FS le siret par défaut",
    { bench: (bench) => bench.withIdentityProviderAccount({}) },
    ({ I }) => {
      I.amOnServiceProvider({ scope: `${MOCK_SP_QUERY.scope} siret` });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200, body: { siret: "81801912700021" } });
    },
  );
});
