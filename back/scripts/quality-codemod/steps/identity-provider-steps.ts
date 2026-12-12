import { identityProviders } from "#seed/identity-providers";
import { identityProviderOf, serviceProviderOf } from "../fixtures.ts";
import type { StepEntry, Test } from "../index.ts";
import { PAGE, signIn } from "./pages.ts";

const REDIRECT_TO_IDP = PAGE;

const NO_ACR = {
  acr_values: null,
  claims: { id_token: { amr: null, acr: null } },
};

const PRIVATE_SIRET = "41816609600069";

function requestedAcrs(t: Test, expected: unknown) {
  return t.assertIdpAcrs(t.response(REDIRECT_TO_IDP), expected);
}

function account(t: Test, claims: Record<string, unknown>) {
  const answer = t.page.answer;
  answer.account = { ...(answer.account as object), ...claims };
}

function idpParam(
  t: Test,
  name: "login_hint" | "origin" | "siret_hint" | "sp_id" | "sp_name",
  expected: string,
) {
  const response = t.response(REDIRECT_TO_IDP);
  const idpAuthorization = t.import("#testing", "idpAuthorization");
  return () =>
    `assert.equal(${idpAuthorization}(${response()}.headers.location).${name}, ${expected});`;
}

function seededServiceProvider(t: Test, description: string) {
  return t.member(
    t.import("#seed/service-providers", "serviceProviders"),
    serviceProviderOf(t.literal(description)).key,
  );
}

export const steps: StepEntry[] = [
  {
    expression:
      /je suis redirigé vers la page login du fournisseur d'identité "([^"]*)"/,
    code: (t, description) => {
      const { url } =
        identityProviders[
          identityProviderOf(
            t.literal(description),
          ) as keyof typeof identityProviders
        ];
      return idpParam(t, "origin", JSON.stringify(new URL(url).origin));
    },
  },
  {
    expression:
      "le fournisseur d'identité garantit un niveau de sécurité {string}",
    code: (t, acr) => {
      t.page.answer.acr = t.value(acr);
    },
  },
  {
    expression: "je m'authentifie",
    code: (t) => {
      return signIn(t);
    },
  },
  {
    expression: "j'utilise un compte usager dont le FI ne fournit pas d'amr",
    code: (t) => {
      t.page.answer.amr = undefined;
    },
  },
  {
    expression: "j'utilise un compte usager dont le FI fournit un amr {string}",
    code: (t, amr) => {
      t.page.answer.amr = t.derive("amr", amr, (v) => v.split(","));
    },
  },
  {
    expression: "j'utilise l'identité avec le sub {string}",
    code: (t, sub) => account(t, { sub: t.value(sub) }),
  },
  {
    expression: "j'utilise un compte usager d'une organisation privée",
    code: (t) => account(t, { siret: PRIVATE_SIRET }),
  },
  {
    expression: "j'utilise le compte usager avec l'email {string}",
    code: (t, email) => account(t, { email: t.value(email) }),
  },
  {
    expression: "j'utilise un compte usager sans email",
    code: (t) => account(t, { email: "" }),
  },
  {
    expression: "j'utilise un compte usager avec téléphone incorrect",
    code: (t) => account(t, { phone_number: "incorrect" }),
  },
  {
    expression: "j'utilise un compte usager avec email incorrect",
    code: (t) => account(t, { email: "incorrect" }),
  },
  {
    expression: "j'utilise un compte usager avec siret incorrect",
    code: (t) => account(t, { siret: "incorrect" }),
  },
  {
    expression: "j'utilise un compte usager dont le FI ne fournit pas le siret",
    code: (t) => {
      t.account.siret = undefined;
    },
  },
  {
    expression: /la page du FI affiche l'id du FS "([^"]*)"/,
    code: (t, description) =>
      idpParam(t, "sp_id", `${seededServiceProvider(t, description)}.key`),
  },
  {
    expression: /la page du FI affiche le nom du FS "([^"]*)"/,
    code: (t, description) =>
      idpParam(t, "sp_name", `${seededServiceProvider(t, description)}.name`),
  },
  {
    expression: /la page du FI affiche le siret_hint "([^"]*)"/,
    code: (t, siretHint) => idpParam(t, "siret_hint", t.value(siretHint).src),
  },
  {
    expression: "le champ identifiant correspond à {string}",
    code: (t, email) => idpParam(t, "login_hint", t.value(email).src),
  },
  {
    expression: /la page du FI n'affiche pas de requestedAcrs/,
    code: (t) => requestedAcrs(t, NO_ACR),
  },
  {
    expression: /la page du FI affiche requestedAcrs "([^"]*)"/,
    code: (t, expected) => {
      const request = t.page.acrRequest;
      if (!request)
        throw new Error("the service provider requests no acr to display");
      const acrs = t.derive("requestedAcrs", expected, (v) =>
        request.key === "values" ? v.split(" ") : v,
      );
      return requestedAcrs(
        t,
        request.key === "acr_values"
          ? { ...NO_ACR, acr_values: acrs }
          : {
              acr_values: null,
              claims: {
                id_token: {
                  amr: null,
                  acr: { essential: true, [request.key]: acrs },
                },
              },
            },
      );
    },
  },
];
