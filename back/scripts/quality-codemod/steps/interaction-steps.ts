import { identityProviderOfEmail } from "../fixtures.ts";
import type { StepEntry } from "../index.ts";
import { followRedirect, pageResponse } from "./pages.ts";

export const steps: StepEntry[] = [
  {
    expression: "je suis redirigé vers la page interaction",
    code: (t) => {
      const lines = followRedirect(t, "GET /api/v2/interaction/:uid");
      const response = t.response({
        interaction: "GET /api/v2/authorize",
        page: "*",
        signedIn: "GET /api/v2/interaction/:uid",
      });
      return [
        ...lines,
        () =>
          `assert.ok(${response()}.text.includes('data-testid="interaction-connection-button"'));`,
      ];
    },
  },
  {
    expression: "j'entre l'email {string}",
    code: (t, email) => {
      t.page.email = email;
    },
  },
  {
    expression: "je clique sur le bouton de connexion",
    code: (t) => {
      const journey = t.page;
      if (journey.email === undefined) throw new Error("no email is entered");
      journey.identityProvider = identityProviderOfEmail(
        t.literal(journey.email),
      );
      const interaction = t.ref(t.stage("interaction"));
      const email = t.value(journey.email);
      return t.advance(
        "identityProvider",
        () => `${interaction}.continueWithEmail(${email.src})`,
        { route: "POST /api/v2/redirect-to-idp" },
      );
    },
  },
  {
    expression: "le champ email correspond à {string}",
    code: (t, email) => {
      const response = pageResponse(t);
      const reader = t.import("#testing", "interactionLoginHint");
      const expected = t.value(email);
      return () =>
        `assert.equal(${reader}(${response()}.text), ${expected.src});`;
    },
  },
  {
    expression:
      "je paramètre un intercepteur pour ne pas afficher la page interaction",
    code: (t) => {
      t.memory.interceptInteraction = "set";
    },
  },
  {
    expression:
      "je navigue directement sur la page de vérification de l'interaction",
    code: (t) => {
      const last = t.page.stages.at(-1);
      if (!last) throw new Error("no interaction is started");
      const response = t.responseOf(last);
      return t.navigate(
        "GET /api/v2/interaction/:uid/verify",
        t.get(
          `\`\${new URL(${response}.headers.location, "http://localhost").pathname}/verify\``,
        ),
      );
    },
  },
  {
    expression: "je suis redirigé vers la page de déconnexion",
    code: (t) => {
      const response = t.response({ page: "*" });
      return () =>
        `assert.ok(${response()}.text.includes("Vous êtes bien déconnecté, vous pouvez fermer votre navigateur."));`;
    },
  },
];
