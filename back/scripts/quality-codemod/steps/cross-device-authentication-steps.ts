import { identityProviderOfEmail, serviceProviderOf } from "../fixtures.ts";
import type { Line, StepEntry, Test } from "../index.ts";
import {
  assertPath,
  clickButton,
  followRedirect,
  pageResponse,
  signIn,
} from "./pages.ts";

const REQUESTS = "GET /api/v2/cross-device-authentication-requests";

function requestsPage(t: Test): Line {
  return t.navigate(
    REQUESTS,
    t.get('"/api/v2/cross-device-authentication-requests"'),
  );
}

function openRequests(t: Test): Line[] {
  const serviceProvider = serviceProviderOf();
  const journey = t.hasPage ? t.page : undefined;
  const visit =
    !journey || journey.stages.length || journey.bare
      ? [t.visit(serviceProvider)]
      : [];
  const seed = t.member(
    t.import("#seed/service-providers", "serviceProviders"),
    serviceProvider.key,
  );
  t.setQuery("redirect_uri", () => `${seed}.redirect_uris[1]`);
  const page = t.page;
  page.xdaRequests = true;
  const click = t.advance(
    "interaction",
    () => `${page.variable}.clickProConnect()`,
  );
  return t.sessions.has(t.browser)
    ? [...visit, click, requestsPage(t)]
    : [...visit, click];
}

function loginAtRieIdentityProvider(t: Test, email: string, acr?: string) {
  const journey = t.page;
  const interaction = t.ref(t.stage("interaction"));
  journey.email = email;
  journey.identityProvider = identityProviderOfEmail(t.literal(email));
  if (acr) journey.answer.acr = t.value(acr);
  const lines: Line[] = [
    t.advance(
      "identityProvider",
      () => `${interaction}.continueWithEmail(${t.value(email).src})`,
      { route: "POST /api/v2/redirect-to-idp" },
    ),
    ...followRedirect(t, "GET /api/v2/rie-idp-warning"),
    ...clickButton(t, "Continuer"),
    signIn(t),
  ];
  return journey.xdaRequests ? [...lines, requestsPage(t)] : lines;
}

export const steps: StepEntry[] = [
  {
    expression:
      "je suis redirigé vers la page du parcours d'authentification cross-device",
    code: (t) =>
      assertPath(
        t,
        /^\/api\/v2\/cross-device-authentication-flow\/[0-9a-f]{24}$/,
      ),
  },
  {
    expression:
      "je mémorise l'URL de la page du parcours d'authentification cross-device",
    code: (t) => {
      const response = pageResponse(t);
      const pagePath = t.import("#testing", "pagePath");
      t.memory.xdaFlowPath = t.fresh("xdaFlowPath");
      const variable = t.memory.xdaFlowPath;
      return () => `const ${variable} = ${pagePath}(${response()});`;
    },
  },
  {
    expression:
      "je suis sur l'URL mémorisée de la page du parcours d'authentification cross-device",
    code: (t) => {
      const path = t.memory.xdaFlowPath;
      if (!path) throw new Error("no cross-device flow URL is memorized");
      return t.navigate(
        "GET /api/v2/cross-device-authentication-flow/:requestId",
        t.get(path),
      );
    },
  },
  {
    expression: "je copie le lien contenu dans l'e-mail",
    code: (t) => {
      const email = t.page.email;
      if (!email) throw new Error("no email is entered");
      const mail = t.fresh("xdaMail");
      return [
        `const ${mail} = bench.mails.findLast(({ to }) => to === ${t.value(email).src});`,
        `assert.ok(${t.import("#testing", "mailLink")}(${mail}?.html));`,
      ];
    },
  },
  {
    expression: "depuis le navigateur RIE, j'accède au lien copié",
    code: (t) => [...t.useBrowser("RIE"), ...openRequests(t)],
  },
  {
    expression: "je clique sur le bouton {string}",
    code: (t, label) =>
      t.literal(label) === "Voir les appareils en attente de vérification"
        ? openRequests(t)
        : clickButton(t, t.literal(label)),
  },
  {
    expression: "le bouton {string} n'est pas affiché",
    code: (t, label) => {
      const response = pageResponse(t);
      const buttonLabels = t.import("#testing", "buttonLabels");
      const expected = t.value(label);
      return () =>
        `assert.ok(!${buttonLabels}(${response()}.text).includes(${expected.src}));`;
    },
  },
  {
    expression: "je me connecte au FI RIE avec l'email {string}",
    code: (t, email) => loginAtRieIdentityProvider(t, email),
  },
  {
    expression:
      "je me connecte au FI RIE avec l'email {string} et le niveau de sécurité {string}",
    code: (t, email, acr) => loginAtRieIdentityProvider(t, email, acr),
  },
  {
    expression: "je vois une seule demande d'authentification cross-device",
    code: (t) => {
      const response = pageResponse(t);
      const requestIds = t.import("#testing", "xdaRequestIds");
      const dates = t.import("#testing", "xdaRequestDates");
      return [
        () => `assert.equal(${requestIds}(${response()}.text).length, 1);`,
        () => `assert.equal(${dates}(${response()}.text).length, 1);`,
        () =>
          `assert.ok(${dates}(${response()}.text).every((date) => !Number.isNaN(Date.parse(date))));`,
      ];
    },
  },
  {
    expression: "j'affiche les emojis de la XDA",
    code: (t) => {
      const response = pageResponse(t);
      const xdaEmojisForm = t.import("#testing", "xdaEmojisForm");
      const form = t.fresh("emojisForm");
      const displayed = t.fresh("emojisDisplayed");
      const submit = t.submit(`${form}.action`, `${form}.fields`);
      const journey = t.page;
      return [
        () => `const ${form} = ${xdaEmojisForm}(${response()}.text);`,
        `assert.ok(${form});`,
        () => `const ${displayed} = await ${submit(journey)};`,
        `assert.equal(${displayed}.status, 204);`,
      ];
    },
  },
  {
    expression:
      "je vois que la demande d'authentification cross-device est approuvée sur l'ordinateur RIE",
    code: (t) => {
      const response = pageResponse(t);
      const pagePath = t.import("#testing", "pagePath");
      const status = t.fresh("reviewStatus");
      const agent = t.agent(t.page);
      return [
        ...assertPath(
          t,
          /^\/api\/v2\/cross-device-authentication-requests\/[0-9a-f]{24}$/,
        ),
        () =>
          `const ${status} = await ${agent}.get(\`\${${pagePath}(${response()})}/status\`);`,
        `assert.equal(${status}.body.status, "approved");`,
      ];
    },
  },
  {
    expression: "je vois que l'authentification cross-device est approuvée",
    code: (t) => {
      const response = pageResponse(t);
      const dataAttribute = t.import("#testing", "dataAttribute");
      return () =>
        `assert.equal(${dataAttribute}(${response()}.text, "status"), "approved");`;
    },
  },
];
