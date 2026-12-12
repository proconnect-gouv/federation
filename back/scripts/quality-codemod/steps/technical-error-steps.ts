import type { StepEntry, Test } from "../index.ts";
import { pageResponse } from "./pages.ts";

function readerAssertion(t: Test, reader: string, expected: string) {
  const response = pageResponse(t);
  const read = t.import("#testing", reader);
  return () => `assert.equal(${read}(${response()}.text), ${expected});`;
}

export const steps: StepEntry[] = [
  {
    expression: "je suis redirigé vers la page erreur technique",
    code: (t) => {
      const response = pageResponse(t);
      return () =>
        `assert.ok(${response()}.text.includes('data-testid="error-section"'));`;
    },
  },
  {
    expression: "le code d'erreur est {string}",
    code: (t, code) => readerAssertion(t, "errorPageCode", t.value(code).src),
  },
  {
    expression: "le titre de la page d'erreur est {string}",
    code: (t, title) =>
      readerAssertion(t, "errorPageTitle", t.value(title).src),
  },
  {
    expression: "le message d'erreur est {string}",
    code: (t, message) =>
      readerAssertion(t, "errorPageMessage", t.value(message).src),
  },
  {
    expression:
      /^le lien retour vers le FS (est|n'est pas) affiché dans la page erreur technique$/,
    code: (t, shown) => {
      const response = pageResponse(t);
      const linkHref = t.import("#testing", "linkHref");
      return () =>
        `assert.${shown === "est" ? "notEqual" : "equal"}(${linkHref}(${response()}.text, "Réessayer de vous connecter"), undefined);`;
    },
  },
  {
    expression: "je navigue sur la page {string}",
    code: (t, path) => {
      const value = t.literal(path);
      return t.navigate(`GET ${value}`, t.get(JSON.stringify(value)));
    },
  },
  {
    expression: "je clique sur le bouton Réessayer de vous connecter",
    code: (t) => {
      const response = pageResponse(t);
      const linkHref = t.import("#testing", "linkHref");
      const href = t.fresh("retryLink");
      return [
        () =>
          `const ${href} = ${linkHref}(${response()}.text, "Réessayer de vous connecter");`,
        `assert.ok(${href});`,
        t.navigate("GET /api/v2/interaction/:uid/error", t.get(href)),
      ];
    },
  },
];
