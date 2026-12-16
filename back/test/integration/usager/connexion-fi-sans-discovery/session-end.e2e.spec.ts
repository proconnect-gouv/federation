import { identityProviders } from "#seed/identity-providers";
import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const issuer = "https://fia-sans-discovery.docker.dev-franceconnect.fr";

const withoutDiscovery = {
  ...identityProviders.mock_idp1,
  attachedEmailDomains: ["sans-discovery.fr"],
  authzURL: `${issuer}/authorize`,
  clientID: "myclientidforfiasansdiscovery",
  discovery: false,
  endSessionURL: "",
  jwksURL: `${issuer}/jwks`,
  name: "fia-sans-discovery",
  title: "Identity Provider sans discovery",
  tokenURL: `${issuer}/token`,
  uid: "fia-sans-discovery",
  url: issuer,
  userInfoURL: `${issuer}/userinfo`,
  userinfo_signed_response_alg: "",
};

describe("FI sans discovery", () => {
  Scenario(
    "un FI sans discovery ni endpoint de déconnexion déconnecte du FS sans passer par le FI",
    {
      bench: (bench) => bench.withIdentityProvider(withoutDiscovery),
    },
    ({ I, bench }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@sans-discovery.fr");
      I.follow(`${issuer}/authorize`);
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.clickLogout();
      I.confirmLogout();
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/");
      it("ne demande pas la déconnexion au FI", () => {
        assert.equal(
          bench.lastEvent("FC_REQUESTED_LOGOUT_FROM_IDP"),
          undefined,
        );
      });
    },
  );
});
