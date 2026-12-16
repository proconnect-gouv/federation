import type { IdentityProviderAccount } from "#mocks/oidc-client";
import {
  type Actor,
  COMMUNE_DE_CLAMART_SIRET,
  invalidIdentityReport,
  mailto,
  Scenario,
} from "#testing";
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
  sub: "1",
};

function authenticateAt(
  I: Actor,
  idp: "fia1" | "fia2",
  account?: IdentityProviderAccount,
) {
  I.amOnServiceProvider({});
  I.clickProConnect();
  I.follow("/api/v2/interaction/<uid>");
  I.continueWithEmail(`test@${idp}.fr`);
  I.follow(`https://${idp}-low.docker.dev-franceconnect.fr/authorize`);
  I.authenticateAtIdentityProvider({ account, acr: "eidas1" });
}

function seeInvalidIdentity(I: Actor) {
  I.seeElement({ role: "heading", name: "Accès impossible" });
  I.see("code erreur : Y500006");
}

describe("Identité reçue du FI", () => {
  for (const idp of ["fia1", "fia2"] as const)
    Scenario(
      `un e-mail au mauvais format de ${idp} mène à l'erreur Y500006 et à un signalement au support avec l'identité reçue`,
      { bench: (bench) => bench.withIdentityProviderAccount(ACCOUNT) },
      ({ I }) => {
        authenticateAt(I, idp, { email: "incorrect" });
        seeInvalidIdentity(I);
        it("propose un signalement au support avec la contrainte et l'identité reçue", () => {
          const link = mailto(
            I.grabAttributeFrom(
              { role: "link", name: "Signaler l’erreur" },
              "href",
            ),
          );
          assert.equal(link.to, "support+federation@proconnect.gouv.fr");
          const report = invalidIdentityReport(link.body);
          assert.ok(report);
          assert.deepEqual(report.constraints, [
            { isEmail: "email must be an email" },
          ]);
          const { aud, exp, iat, iss, ...identity } = report.identity;
          assert.deepEqual(identity, { ...ACCOUNT, email: "incorrect" });
        });
      },
    );

  Scenario("une identité sans e-mail mène à l'erreur Y500006", ({ I }) => {
    authenticateAt(I, "fia1", { email: "" });
    seeInvalidIdentity(I);
  });

  Scenario(
    "un siret au mauvais format, sans siret par défaut au FI, mène à l'erreur Y500006",
    ({ I }) => {
      authenticateAt(I, "fia2", { siret: "incorrect" });
      seeInvalidIdentity(I);
    },
  );

  Scenario(
    "une identité sans siret, sans siret par défaut au FI, mène à l'erreur Y500006",
    { bench: (bench) => bench.withIdentityProviderAccount({}) },
    ({ I }) => {
      authenticateAt(I, "fia2", { siret: undefined });
      seeInvalidIdentity(I);
    },
  );

  Scenario(
    "un siret inconnu d'API Entreprise affiche que la vérification de l'organisation est indisponible",
    {
      bench: (bench) =>
        bench
          .withApiEntreprise({
            [COMMUNE_DE_CLAMART_SIRET]: Response.json(
              {
                errors: [
                  {
                    code: "00301",
                    detail: "Le siret indiqué n'existe pas ou n'est pas connu.",
                    title: "Entité non trouvée",
                  },
                ],
              },
              { status: 404 },
            ),
          })
          .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET }),
    },
    ({ I }) => {
      authenticateAt(I, "fia1");
      I.seeResponse({ status: 503 });
      I.see("code erreur : Y500028");
      I.see("Vérification de votre organisation temporairement indisponible");
    },
  );
});
