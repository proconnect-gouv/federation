import { identityProviders } from "#seed/identity-providers";
import { Scenario } from "#testing";
import { describe } from "node:test";

const cerbere = {
  ...identityProviders.mock_idp1,
  attachedEmailDomains: ["developpement-durable.gouv.fr"],
  clientID: "myclientidforcerbere",
  discoveryUrl:
    "https://authentification.recette.din.developpement-durable.gouv.fr/.well-known/openid-configuration",
  endSessionURL:
    "https://authentification.recette.din.developpement-durable.gouv.fr/user/session/end",
  name: "cerbere",
  title: "Cerbère",
  uid: "cerbere",
  url: "https://authentification.recette.din.developpement-durable.gouv.fr",
};

describe("FI choisi par le domaine de l'e-mail", () => {
  for (const [email, authorize] of [
    [
      "albus.dumbledore@example.com",
      "https://moncomptepro.docker.dev-franceconnect.fr/authorize",
    ],
    [
      "hades@developpement-durable.gouv.fr",
      "https://authentification.recette.din.developpement-durable.gouv.fr/authorize",
    ],
  ]) {
    Scenario(
      `${email} est envoyé au FI attaché à son domaine`,
      { bench: (b) => b.withIdentityProvider(cerbere) },
      ({ I }) => {
        I.amOnServiceProvider({});
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail(email);
        I.follow(authorize);
      },
    );
  }
});
