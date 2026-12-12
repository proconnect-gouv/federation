import type { Line, StageName, Test } from "../index.ts";

export const PAGE: Partial<Record<StageName, string>> = {
  identityProvider: "*",
  interaction: "GET /api/v2/authorize",
  page: "*",
  signedIn: "GET /api/v2/oidc-callback",
};

const BUTTON_ROUTES: Record<string, string> = {
  Oui: "POST /api/v2/cross-device-authentication-requests/:requestId/approve",
  "Continuer vers le Fournisseur de Service":
    "POST /api/v2/cross-device-authentication-flow/:requestId/continue",
  Vérifier: "POST /api/v2/cross-device-authentication-requests/:requestId",
  "Vérifier depuis le poste sécurisé":
    "POST /api/v2/cross-device-authentication-request",
};

const CONTINUE_ROUTES: Record<string, string> = {
  "GET /api/v2/identity-provider-selection":
    "POST /api/v2/identity-provider-selection",
  "GET /api/v2/rie-idp-warning": "POST /api/v2/proceed-to-idp",
  "GET /api/v2/verify-email": "POST /api/v2/verify-email",
};

export function pageResponse(t: Test) {
  return t.response(PAGE);
}

export function followRedirect(t: Test, route: string): Line[] {
  return t.page.stages.at(-1)?.name === "identityProvider"
    ? [t.follow(route)]
    : [];
}

export function assertPath(t: Test, path: string | RegExp): Line[] {
  const response = pageResponse(t);
  const pagePath = t.import("#testing", "pagePath");
  return [
    () => `assert.equal(${response()}.status, 200);`,
    () =>
      typeof path === "string"
        ? `assert.equal(${pagePath}(${response()}), ${JSON.stringify(path)});`
        : `assert.match(${pagePath}(${response()}), ${path});`,
  ];
}

export function clickButton(t: Test, label: string): Line[] {
  const response = pageResponse(t);
  const route =
    BUTTON_ROUTES[label] ??
    CONTINUE_ROUTES[t.page.stages.at(-1)?.route ?? ""] ??
    `POST ${label}`;
  const formOf = t.import("#testing", "formOf");
  const form = t.fresh("form");
  return [
    () =>
      `const ${form} = ${formOf}(${response()}.text, ${JSON.stringify(label)});`,
    `assert.ok(${form});`,
    t.navigate(route, t.submit(`${form}.action`, `${form}.fields`)),
  ];
}

export function signIn(t: Test): Line {
  const journey = t.page;
  const { account } = journey.answer;
  const answer = () => {
    const given = { ...journey.answer, account };
    return Object.values(given).some((v) => v !== undefined) ? t.js(given) : "";
  };
  if (!journey.identityProvider)
    throw new Error("no identity provider is reached");
  t.sessions.set(t.browser, journey.identityProvider);
  const last = journey.stages.at(-1);
  if (last?.name === "identityProvider") {
    const identityProvider = t.ref(last);
    return t.advance(
      "signedIn",
      () => `${identityProvider}.authenticate(${answer()})`,
    );
  }
  if (!last) throw new Error("the journey has not started");
  const response = t.responseOf(last);
  return t.advance(
    "signedIn",
    () =>
      `${journey.variable}.atIdentityProvider(${response}).authenticate(${answer()})`,
  );
}

const STAGE_ROUTES: Record<StageName, string> = {
  identityProvider: "POST /api/v2/redirect-to-idp",
  interaction: "GET /api/v2/authorize",
  page: "GET /",
  signedIn: "GET /api/v2/oidc-callback",
};

export function assertsCurrentPage(t: Test) {
  const stage = t.hasPage ? t.page.stages.at(-1) : undefined;
  if (stage) t.assertsRoute(stage.route ?? STAGE_ROUTES[stage.name]);
}
