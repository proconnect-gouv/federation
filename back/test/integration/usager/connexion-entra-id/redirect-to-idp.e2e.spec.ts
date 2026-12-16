import { identityProviders } from "#seed/identity-providers";
import { Scenario } from "#testing";
import { describe } from "node:test";

describe("FI Entra ID", () => {
  Scenario(
    "l'usager d'un FI Entra ID y est redirigé avec les scopes Entra ID et sans claims",
    {
      bench: (bench) =>
        bench.withIdentityProvider({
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
        }),
    },
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@entra-id.fr");
      I.follow("https://entra-id.docker.dev-franceconnect.fr/authorize", {
        claims: null,
        scope: "openid email profile",
      });
    },
  );
});
