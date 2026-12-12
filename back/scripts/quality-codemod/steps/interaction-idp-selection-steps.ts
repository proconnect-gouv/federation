import { identityProviderOfTitle } from "../fixtures.ts";
import type { StepEntry } from "../index.ts";
import { assertPath, followRedirect, pageResponse } from "./pages.ts";

const SELECTION = "GET /api/v2/identity-provider-selection";

export const steps: StepEntry[] = [
  {
    expression: /^le fournisseur d'identité "([^"]+)" (est|n'est pas) affiché$/,
    code: (t, title, shown) => {
      const response = pageResponse(t);
      const choices = t.import("#testing", "identityProviderChoices");
      const expected = t.value(title);
      return () =>
        `assert.ok(${shown === "est" ? "" : "!"}${choices}(${response()}.text).some(({ title }) => title === ${expected.src}));`;
    },
  },
  {
    expression: "je choisis le fournisseur d'identité {string}",
    code: (t, title) => {
      const journey = t.page;
      journey.identityProvider = identityProviderOfTitle(t.literal(title));
      const followed = followRedirect(t, SELECTION);
      const response = pageResponse(t);
      const formOf = t.import("#testing", "formOf");
      const choices = t.import("#testing", "identityProviderChoices");
      const form = t.fresh("form");
      const choice = t.fresh("choice");
      const expected = t.value(title);
      const agent = t.agent(journey);
      return [
        ...followed,
        () => `const ${form} = ${formOf}(${response()}.text, "Continuer");`,
        `assert.ok(${form});`,
        () =>
          `const ${choice} = ${choices}(${response()}.text).find(({ title }) => title === ${expected.src});`,
        `assert.ok(${choice});`,
        t.advance(
          "identityProvider",
          () =>
            `${journey.variable}.atIdentityProvider(await ${agent}.post(${form}.action).type("form").send({ ...${form}.fields, identityProviderUid: ${choice}.uid }))`,
          { route: "POST /api/v2/identity-provider-selection" },
        ),
      ];
    },
  },
  {
    expression:
      "je suis redirigé vers la page permettant la selection d'un fournisseur d'identité",
    code: (t) => [
      ...followRedirect(t, SELECTION),
      ...assertPath(t, "/api/v2/identity-provider-selection"),
    ],
  },
  {
    expression:
      "le fournisseur d'identité {string} est positionné en dernier dans la liste des fournisseurs d'identité",
    code: (t, title) => {
      const response = pageResponse(t);
      const choices = t.import("#testing", "identityProviderChoices");
      const expected = t.value(title);
      return () =>
        `assert.equal(${choices}(${response()}.text).at(-1)?.title, ${expected.src});`;
    },
  },
];
