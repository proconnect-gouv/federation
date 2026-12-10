import { identityProviderOfEmail } from "../fixtures.ts";
import type { StepEntry } from "../index.ts";
import { mailedCode, verificationForm } from "./email-verification-steps.ts";

export const steps: StepEntry[] = [
  {
    expression:
      "je valide le code de confirmation reçu par e-mail sans poursuivre la cinématique",
    code: (t) => {
      const { code, lines } = mailedCode(t);
      const { form, lines: formLines } = verificationForm(t);
      const verified = t.fresh("verified");
      t.assertsRoute("POST /api/v2/verify-email");
      return [
        ...lines,
        ...formLines,
        `const ${verified} = await ${t.agent(t.page)}.post(${form}.action).type("form").send({ ...${form}.fields, verify_email_token: ${code} });`,
        `assert.equal(${verified}.status, 302);`,
        `assert.match(${verified}.headers.location, /\\/interaction\\/.+\\/verify$/);`,
      ];
    },
  },
  {
    expression:
      "je relance une connexion avec l'email {string} dans la même session",
    code: (t, email) => {
      const journey = t.page;
      const { form, lines } = verificationForm(t);
      journey.email = email;
      journey.identityProvider = identityProviderOfEmail(t.literal(email));
      const agent = t.agent(journey);
      return [
        ...lines,
        t.advance(
          "identityProvider",
          () =>
            `${journey.variable}.atIdentityProvider(await ${agent}.post("/api/v2/redirect-to-idp").type("form").send({ csrfToken: ${form}.fields.csrfToken, email: ${t.value(email).src} }))`,
          { route: "POST /api/v2/redirect-to-idp" },
        ),
      ];
    },
  },
];
