import type { Line, StepEntry, Test } from "../index.ts";
import { assertPath, pageResponse } from "./pages.ts";

const VERIFY_EMAIL = "POST /api/v2/verify-email";

export function verificationForm(t: Test): { form: string; lines: Line[] } {
  const response = pageResponse(t);
  const formOf = t.import("#testing", "formOf");
  const form = t.fresh("form");
  return {
    form,
    lines: [
      () => `const ${form} = ${formOf}(${response()}.text, "Continuer");`,
      `assert.ok(${form});`,
    ],
  };
}

export function mailedCode(t: Test): { code: string; lines: Line[] } {
  const to = t.memory.mailedTo;
  if (!to) throw new Error("no e-mail is sent");
  const mail = t.fresh("mail");
  return {
    code: `${t.import("#testing", "otpCode")}(${mail}.html)`,
    lines: [
      `const ${mail} = bench.mails.findLast(({ to }) => to === ${to});`,
      `assert.ok(${mail}?.html);`,
    ],
  };
}

function submitCode(t: Test, code: string): Line[] {
  const { form, lines } = verificationForm(t);
  return [
    ...lines,
    t.navigate(
      VERIFY_EMAIL,
      t.submit(
        `${form}.action`,
        `{ ...${form}.fields, verify_email_token: ${code} }`,
      ),
    ),
  ];
}

export const steps: StepEntry[] = [
  { expression: "la base de données est réinitialisée", code: () => [] },
  {
    expression: "je suis redirigé vers la page de vérification de l'email",
    code: (t) => assertPath(t, "/api/v2/verify-email"),
  },
  {
    expression: "un e-mail a été envoyé à {string}",
    code: (t, email) => {
      const response = pageResponse(t);
      const alertMessage = t.import("#testing", "alertMessage");
      t.memory.mailedTo = t.value(email).src;
      const expected = t.value(`Vérifiez les emails envoyés à ${email}.`);
      return () =>
        `assert.equal(${alertMessage}(${response()}.text, "info"), ${expected.src});`;
    },
  },
  {
    expression: "la boîte de réception contient 1 e-mail",
    code: () => "assert.equal(bench.mails.length, 1);",
  },
  {
    expression: "je vois un bouton {string} désactivé",
    code: (t, label) => {
      const response = pageResponse(t);
      const buttonLabels = t.import("#testing", "buttonLabels");
      const dataAttribute = t.import("#testing", "dataAttribute");
      const expected = t.value(label);
      return [
        () =>
          `assert.ok(${buttonLabels}(${response()}.text).includes(${expected.src}));`,
        () =>
          `assert.ok(Date.parse(${dataAttribute}(${response()}.text, "countdown-end-date")) > Date.now());`,
      ];
    },
  },
  {
    expression: "je vois le message d'erreur {string}",
    code: (t, message) => {
      const response = pageResponse(t);
      const alertMessage = t.import("#testing", "alertMessage");
      const expected = t.value(message);
      return () =>
        `assert.equal(${alertMessage}(${response()}.text, "error"), ${expected.src});`;
    },
  },
  {
    expression: "je rentre le code de confirmation {string} {int} fois",
    code: (t, code, times) => {
      const { form, lines } = verificationForm(t);
      const submit = t.submit(
        `${form}.action`,
        `{ ...${form}.fields, verify_email_token: ${t.value(code).src} }`,
      );
      const journey = t.page;
      return [
        ...lines,
        () =>
          `for (let attempt = 1; attempt < ${t.literal(times)}; attempt++) await ${submit(journey)};`,
        t.navigate(VERIFY_EMAIL, submit),
      ];
    },
  },
  {
    expression: "je rentre le code de confirmation {string}",
    code: (t, code) => submitCode(t, t.value(code).src),
  },
  {
    expression: "je rentre le code de confirmation reçu par e-mail",
    code: (t) => {
      const { code, lines } = mailedCode(t);
      return [...lines, ...submitCode(t, code)];
    },
  },
];
