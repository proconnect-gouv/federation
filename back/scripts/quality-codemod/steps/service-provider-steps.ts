import { identityProviders } from "#seed/identity-providers";
import {
  ACR_VALUES_FOR_2FA,
  COMMUNE_DE_CLAMART_SIRET,
  DEFAULT_ID_TOKEN_CLAIMS,
  SUPPORTED_ACR_VALUES,
  defaultAccount,
  getDefaultUser,
  identityProviderInfo,
  identityProviderOf,
  identityProviderOfEmail,
  scopeOf,
  serviceProviderOf,
} from "../fixtures.ts";
import type { Journey, StepEntry, Test } from "../index.ts";

const ALIAS_SCOPE_CLAIMS: Record<string, string[]> = {
  chorusdt: ["chorusdt:matricule", "chorusdt:societe"],
  openid: ["sub"],
  phone: ["phone_number"],
};
const IDP_ACR = "eidas2";
const UUID = "/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/";
const AFTER_SIGN_IN = "GET /api/v2/authorize/:uid";
const POST_LOGOUT_REDIRECT_URI =
  "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback";

function errorRedirect(t: Test) {
  return t.response({
    interaction: "GET /api/v2/authorize",
    page: "*",
    signedIn: AFTER_SIGN_IN,
  });
}

function logout(t: Test, redirect: boolean) {
  const journey = t.connected();
  const tokens = t.tokens(journey);
  const identityProvider = t.sessions.get(t.browser);
  t.sessions.delete(t.browser);
  const options = [
    ...(identityProvider ? [] : ["atIdentityProvider: false"]),
    ...(redirect ? [] : ["postLogoutRedirect: false"]),
  ];
  const page = t.advance(
    "page",
    () =>
      `${journey.variable}.logout(${journey.vars.token}.body.id_token${options.length ? `, { ${options.join(", ")} }` : ""})`,
    { journey, route: "POST /api/v2/session/end/confirm" },
  );
  const loggedOut = t.ref(journey.stages.at(-1));
  journey.loggedOut = `${loggedOut}.response`;
  if (!identityProvider) return [...tokens, page];
  const issuer = identityProviders[
    identityProvider.key as keyof typeof identityProviders
  ].url.replace(/\/$/, "");
  return [
    ...tokens,
    page,
    `assert.deepEqual(${t.import("#testing", "idpEndSession")}(${loggedOut}.endSession.headers.location), ${t.js(
      {
        endpoint: `${issuer}/session/end`,
        idTokenHintIssuer: issuer,
        postLogoutRedirectUri: POST_LOGOUT_REDIRECT_URI,
      },
    )});`,
  ];
}

function siretScope(journey: Journey) {
  if (journey.query.some(({ key }) => key === "scope")) return;
  journey.query.push({
    comments: [],
    key: "scope",
    value: () => "`${MOCK_SP_QUERY.scope} siret`",
  });
}

function redirectUri(t: Test, journey: Journey) {
  const sent = journey.query.find(({ key }) => key === "redirect_uri");
  if (sent) return sent.value();
  return journey.serviceProvider.isDefault
    ? `${t.import("#testing", "MOCK_SP_QUERY")}.redirect_uri`
    : `${t.seed(journey)}.redirect_uris[0]`;
}

function loggedOutAssertion(t: Test, journey: Journey, response: string) {
  t.assertsRoute("POST /api/v2/session/end/confirm");
  const key = `logged out ${response}`;
  if (t.memory[key]) return [];
  t.memory[key] = "asserted";
  return [
    `assert.equal(${t.import("#testing", "spCallback")}(${response}.headers.location).redirectUri, ${t.seed(journey)}.post_logout_redirect_uris[0]);`,
  ];
}

function clickProConnect(t: Test, extra: () => Record<string, unknown>) {
  const journey = t.editablePage();
  if (t.memory.interceptInteraction) {
    delete t.memory.interceptInteraction;
    return t.advance("page", () => `${journey.variable}.authorize()`, {
      raw: true,
      route: "GET /api/v2/authorize",
    });
  }
  return t.advance("interaction", () => {
    const query = extra();
    return `${journey.variable}.clickProConnect(${Object.keys(query).length ? t.js(query) : ""})`;
  });
}

function idTokenAssertion(t: Test, assertion: (idToken: string) => string) {
  const journey = t.connected();
  t.assertsRoute("POST /api/v2/token");
  return [...t.idToken(journey), assertion(journey.vars.idToken)];
}

function idpAmr(t: Test) {
  const journey = t.connected();
  if (!("amr" in journey.answer)) journey.answer.amr = ["pwd"];
}

function subAssertion(
  t: Test,
  {
    assertion,
    expected,
  }: { assertion: "equal" | "notEqual"; expected: string },
) {
  const journey = t.connected();
  t.assertsRoute("GET /api/v2/userinfo");
  const userinfo = t.userinfo(journey);
  const sub = `${t.userinfoClaims(journey)}.sub`;
  return [
    ...userinfo,
    ...(assertion === "notEqual"
      ? [
          `assert.equal(${journey.vars.userinfo}.status, 200);`,
          `assert.match(${sub}, ${UUID});`,
        ]
      : []),
    `assert.${assertion}(${sub}, ${expected});`,
  ];
}

function forwardedAcrs(t: Test, journey: Journey, assertedAcr: string) {
  const stage = t.stage("identityProvider", journey);
  if (
    "acr" in journey.answer ||
    !stage ||
    !t.stage("signedIn", journey) ||
    journey.vars.forwardedAcrs
  )
    return [];
  journey.vars.forwardedAcrs = "asserted";
  const request = journey.acrRequest;
  const supported = (value: string) =>
    value.split(" ").filter((acr) => SUPPORTED_ACR_VALUES.includes(acr));
  for (const { line, value } of request ? t.rowsOf(request.raw) : []) {
    const dropped = value
      .split(" ")
      .filter((acr) => !supported(value).includes(acr));
    if (dropped.length)
      t.warn(
        line,
        `the forwarded acr leaves out "${dropped.join(" ")}", which the app config does not support: asserted from supportedAcrValues, not from the step text`,
      );
  }
  const noAcr = { id_token: { amr: null, acr: null } };
  const expected =
    request === undefined
      ? { acr_values: t.value(assertedAcr), claims: noAcr }
      : request.key === "acr_values"
        ? {
            acr_values: t.derive(
              "forwardedAcrValues",
              request.raw,
              (v) => supported(v).join(" ") || null,
            ),
            claims: noAcr,
          }
        : {
            acr_values: null,
            claims: {
              id_token: {
                amr: null,
                acr: {
                  essential: true,
                  [request.key]: t.derive("forwardedAcr", request.raw, (v) =>
                    request.key === "values"
                      ? supported(v)
                      : supported(v).join(" "),
                  ),
                },
              },
            },
          };
  const identityProvider = t.ref(stage);
  return t.assertIdpAcrs(() => `${identityProvider}.response`, expected);
}

export const steps: StepEntry[] = [
  {
    expression: "je navigue sur la page fournisseur de service",
    code: (t) => t.visit(serviceProviderOf()),
  },
  {
    expression: /je navigue sur la page fournisseur de service "([^"]+)"/,
    code: (t, description) =>
      t.visit(serviceProviderOf(t.literal(description))),
  },
  {
    expression: "le fournisseur de service demande le claim {string}",
    code: (t, claim) =>
      t.claims(() => ({
        ...Object.fromEntries(
          Object.keys(DEFAULT_ID_TOKEN_CLAIMS).map((key) => [key, undefined]),
        ),
        [t.literal(claim)]: null,
      })),
  },
  {
    expression: "le fournisseur de service requiert le claim {string}",
    code: (t, claim) =>
      t.claims((claims) => ({
        ...claims,
        [t.literal(claim)]: { essential: true },
      })),
  },
  {
    expression:
      "le fournisseur de service requiert le claim {string} avec la valeur {string}",
    code: (t, claim, value) => {
      if (t.literal(claim) === "acr")
        t.editablePage().acrRequest = { key: "value", raw: value };
      t.claims((claims) => ({
        ...claims,
        [claim]: { essential: true, value: t.value(value) },
      }));
    },
  },
  {
    expression:
      "le fournisseur de service requiert le claim {string} avec les valeurs {string}",
    code: (t, claim, values) => {
      if (t.literal(claim) === "acr")
        t.editablePage().acrRequest = { key: "values", raw: values };
      t.claims((claims) => ({
        ...claims,
        [claim]: {
          essential: true,
          values: t.derive("values", values, (v) => v.split(" ")),
        },
      }));
    },
  },
  {
    expression: "le fournisseur de service ne requiert pas le claim {string}",
    code: (t, claim) =>
      t.claims((claims) => ({ ...claims, [t.literal(claim)]: undefined })),
  },
  {
    expression: "le fournisseur de service envoie le siret_hint {string}",
    code: (t, siretHint) => {
      const value = t.value(siretHint);
      t.setQuery("siret_hint", () => value.src);
    },
  },
  {
    expression:
      "le fournisseur de service demande un niveau de sécurité {string} via acr_values",
    code: (t, acr) => {
      const value = t.value(acr);
      t.setQuery("acr_values", () => value.src);
      t.page.acrRequest = { key: "acr_values", raw: acr };
    },
  },
  {
    expression:
      "le fournisseur de service requiert un niveau de sécurité {string}",
    code: (t, acr) => {
      t.claims((claims) => ({
        ...claims,
        acr: { essential: true, value: t.value(acr) },
      }));
      t.page.acrRequest = { key: "value", raw: acr };
    },
  },
  {
    expression:
      /^le fournisseur de service requiert l'accès aux informations (?:du|des) scopes? "([^"]+)"$/,
    code: (t, description) => {
      const scope = t.derive(
        "scope",
        description,
        (d) => scopeOf(d).join(" ") || undefined,
      );
      t.setQuery("scope", () => scope.src);
    },
  },
  {
    expression: "je clique sur le bouton ProConnect",
    code: (t) => clickProConnect(t, () => ({})),
  },
  {
    expression: "je clique sur le bouton ProConnect PKCE",
    code: (t) => {
      const journey = t.editablePage();
      journey.pkce = true;
      const has = (key: string) => journey.query.some((q) => q.key === key);
      const challenge = t.code(
        `${t.import("node:crypto", "createHash")}("sha256").update(${t.request("tokenPkceRequest")}.code_verifier).digest("base64url")`,
      );
      return clickProConnect(t, () => ({
        code_challenge: has("code_challenge") ? undefined : challenge,
        code_challenge_method: has("code_challenge_method")
          ? undefined
          : "S256",
      }));
    },
  },
  {
    expression: "je clique sur le bouton ProConnect deux facteurs",
    code: (t) => {
      t.editablePage().acrRequest = {
        key: "values",
        raw: ACR_VALUES_FOR_2FA.join(" "),
      };
      return clickProConnect(t, () => ({
        claims: {
          id_token: { acr: { essential: true, values: ACR_VALUES_FOR_2FA } },
        },
      }));
    },
  },
  {
    expression:
      /je suis redirigé vers la page fournisseur de service "([^"]+)"/,
    code: (t, description) => {
      const journey = t.page;
      if (
        serviceProviderOf(t.literal(description)).key !==
        journey.serviceProvider.key
      )
        throw new Error(
          `the page is not the service provider "${description}"`,
        );
      const last = journey.stages.at(-1);
      if (last?.route === "POST /api/v2/session/end/confirm")
        return loggedOutAssertion(t, journey, t.responseOf(last));
      const response = errorRedirect(t);
      const spCallback = t.import("#testing", "spCallback");
      return () =>
        `assert.equal(${spCallback}(${response()}.headers.location).redirectUri, ${redirectUri(t, journey)});`;
    },
  },
  {
    expression: "je suis connecté au fournisseur de service",
    code: (t) => {
      const journey = t.connected();
      if (t.memory[`connected ${journey.variable}`]) return [];
      t.memory[`connected ${journey.variable}`] = "asserted";
      t.assertsRoute("POST /api/v2/token");
      const lines = t.userinfo(journey);
      return [
        ...lines,
        `assert.equal(${journey.vars.token}.status, 200);`,
        `assert.equal(${journey.vars.userinfo}.status, 200);`,
      ];
    },
  },
  {
    expression: "je suis déconnecté du fournisseur de service",
    code: (t) => {
      const { key } = t.page.serviceProvider;
      const journey = t.journeys.findLast(
        (j) => j.serviceProvider.key === key && j.loggedOut,
      );
      if (!journey?.loggedOut)
        throw new Error("the service provider did not sign out");
      return loggedOutAssertion(t, journey, journey.loggedOut);
    },
  },
  {
    expression: "je clique sur le bouton de déconnexion",
    code: (t) => logout(t, true),
  },
  {
    expression: "je clique sur le bouton de déconnexion sans redirection",
    code: (t) => logout(t, false),
  },
  {
    expression: "le fournisseur de service envoie le login_hint {string}",
    code: (t, loginHint) => {
      const value = t.value(loginHint);
      t.setQuery("login_hint", () => value.src);
      t.page.identityProvider = identityProviderOfEmail(t.literal(loginHint));
    },
  },
  {
    expression: "le fournisseur de service envoie la redirect_uri {string}",
    code: (t, uri) => {
      const value = t.value(uri);
      t.setQuery("redirect_uri", () => value.src);
    },
  },
  {
    expression:
      /je rentre l'id du fournisseur d'identité "([^"]+)" dans le champ idp_hint/,
    code: (t, description) => {
      const key = identityProviderOf(t.literal(description));
      const uid = `${t.member(t.import("#seed/identity-providers", "identityProviders"), key)}.uid`;
      t.setQuery("idp_hint", () => uid);
      t.page.identityProvider = identityProviderInfo(key);
      const email = `test@${identityProviders[key as keyof typeof identityProviders].attachedEmailDomains[0]}`;
      t.page.answer.account = { email, sub: email };
      t.warn(
        t.scenarioLine,
        `the identity provider is reached without a login_hint: the account email ${email} is made up`,
      );
    },
  },
  {
    expression:
      /je rentre un id qui ne correspond à aucun fournisseur d'identité dans le champ idp_hint/,
    code: (t) => t.setQuery("idp_hint", () => '"not-an-idp-id"'),
  },
  {
    expression:
      "le siret transmis au fournisseur de service est le suivant {string}",
    code: (t, siret) => {
      const journey = t.connected();
      if (siret === COMMUNE_DE_CLAMART_SIRET && !Object.keys(t.account).length)
        t.account = { siret };
      siretScope(journey);
      t.import("#testing", "MOCK_SP_QUERY");
      t.assertsRoute("GET /api/v2/userinfo");
      return [
        ...t.userinfo(journey),
        `assert.equal(${t.userinfoClaims(journey)}.siret, ${t.value(siret).src});`,
      ];
    },
  },
  {
    expression:
      /le fournisseur de service "([^"]+)" a accès aux informations (?:du|des) scopes? "([^"]+)" en provenance du FI "([^"]+)"/,
    code: (t, spDescription, scopeDescription, idpDescription) => {
      const journey = t.connected();
      if (serviceProviderOf(t.literal(spDescription)).userinfoSigned)
        throw new Error("signed userinfo responses are not ported yet");
      const idp = identityProviderOf(t.literal(idpDescription));
      const user = getDefaultUser();
      t.account = { ...defaultAccount(), ...t.account };
      if (journey.email === undefined) throw new Error("no email is entered");
      const email = t.value(journey.email);
      const idpId = t.code(
        `${t.member(t.import("#seed/identity-providers", "identityProviders"), idp)}.uid`,
      );
      const claimsOf = (description: string) =>
        [
          ...new Set(
            scopeOf(description).flatMap((s) => ALIAS_SCOPE_CLAIMS[s] ?? [s]),
          ),
        ].filter((claim) => claim !== "sub");
      const idpAcr = t.derive("idpAcr", scopeDescription, (d) =>
        claimsOf(d).includes("idp_acr") ? IDP_ACR : undefined,
      );
      if (idpAcr.src !== "undefined") journey.answer.acr ??= idpAcr;
      const expected = t.derive("claims", scopeDescription, (d) => {
        const known: Record<string, unknown> = {
          ...user,
          email,
          idp_acr: IDP_ACR,
          idp_id: idpId,
        };
        const claims = claimsOf(d).filter(
          (claim) => known[claim] !== undefined,
        );
        return Object.fromEntries(claims.map((claim) => [claim, known[claim]]));
      });
      t.assertsRoute("GET /api/v2/userinfo");
      return [
        ...t.userinfo(journey),
        `const { sub, ...claims } = ${t.userinfoClaims(journey)};`,
        `assert.match(sub, ${UUID});`,
        `assert.deepEqual(claims, ${expected.src});`,
      ];
    },
  },
  {
    expression: "la cinématique a utilisé le niveau de sécurité {string}",
    code: (t, acr) => {
      const journey = t.connected();
      t.assertsRoute("POST /api/v2/token");
      return [
        ...forwardedAcrs(t, journey, acr),
        ...t.idToken(journey),
        `assert.equal(${journey.vars.idToken}.acr, ${t.value(acr).src});`,
      ];
    },
  },
  {
    expression: "la cinématique a renvoyé le claim {string}",
    code: (t, claim) =>
      idTokenAssertion(
        t,
        (idToken) =>
          `assert.equal(typeof ${t.member(idToken, t.literal(claim))}, "string");`,
      ),
  },
  {
    expression: "la cinématique a renvoyé l'amr {string}",
    code: (t, amr) => {
      idpAmr(t);
      return idTokenAssertion(
        t,
        (idToken) =>
          `assert.deepEqual(${idToken}.amr, ${t.derive("amr", amr, (v) => v.split(",")).src});`,
      );
    },
  },
  {
    expression: "la cinématique n'a pas renvoyé d'amr",
    code: (t) => {
      idpAmr(t);
      return idTokenAssertion(
        t,
        (idToken) => `assert.ok(!("amr" in ${idToken}));`,
      );
    },
  },
  {
    expression:
      "je suis redirigé vers la page erreur du fournisseur de service",
    code: (t) => {
      const journey = t.page;
      const response = errorRedirect(t);
      const spCallback = t.import("#testing", "spCallback");
      return [
        () =>
          `assert.equal(${spCallback}(${response()}.headers.location).redirectUri, ${redirectUri(t, journey)});`,
        () =>
          `assert.ok(${spCallback}(${response()}.headers.location).params.has("error"));`,
      ];
    },
  },
  {
    expression: "le titre de l'erreur fournisseur de service est {string}",
    code: (t, error) => {
      const response = errorRedirect(t);
      const callbackParams = t.import("#testing", "callbackParams");
      const expected = t.value(error);
      return () =>
        `assert.equal(${callbackParams}(${response()}.headers.location).get("error"), ${expected.src});`;
    },
  },
  {
    expression:
      "la description de l'erreur fournisseur de service est {string}",
    code: (t, description) => {
      const response = errorRedirect(t);
      const callbackParams = t.import("#testing", "callbackParams");
      const expected = t.derive(
        "errorDescription",
        description,
        decodeURIComponent,
      );
      return () =>
        `assert.equal(${callbackParams}(${response()}.headers.location).get("error_description"), ${expected.src});`;
    },
  },
  {
    expression: "je mémorise le sub envoyé au fournisseur de service",
    code: (t) => {
      const journey = t.connected();
      const lines = t.userinfo(journey);
      t.memory.sub = t.fresh("spSub");
      return [
        ...lines,
        `const ${t.memory.sub} = ${t.userinfoClaims(journey)}.sub;`,
      ];
    },
  },
  {
    expression:
      /^le sub transmis au fournisseur de service est (identique|différent) [ad]u sub mémorisé$/,
    code: (t, comparison) => {
      if (!t.memory.sub) throw new Error("no sub is memorized");
      return subAssertion(t, {
        assertion: comparison === "identique" ? "equal" : "notEqual",
        expected: t.memory.sub,
      });
    },
  },
  {
    expression:
      "le sub transmis au fournisseur de service est le suivant {string}",
    code: (t, sub) =>
      subAssertion(t, { assertion: "equal", expected: t.value(sub).src }),
  },
  {
    expression:
      "le sub transmis au fournisseur de service n'est pas le suivant {string}",
    code: (t, sub) =>
      subAssertion(t, { assertion: "notEqual", expected: t.value(sub).src }),
  },
  {
    expression: "je rentre {string} dans le champ prompt",
    code: (t, prompt) => {
      const value = t.derive("prompt", prompt, (p) =>
        p === "disabled" ? undefined : p,
      );
      t.setQuery("prompt", () => value.src);
    },
  },
  {
    expression:
      "le fournisseur de service demande un max_age de {int} secondes",
    code: (t, maxAge) => {
      const value = t.literal(maxAge);
      t.setQuery("max_age", () => JSON.stringify(value));
    },
  },
  {
    expression: "je mémorise l'auth_time envoyé au fournisseur de service",
    code: (t) => {
      const journey = t.connected();
      const lines = t.idToken(journey);
      t.memory.authTime = t.fresh("spAuthTime");
      return [
        ...lines,
        `const ${t.memory.authTime} = ${journey.vars.idToken}.auth_time;`,
        `await ${t.import("node:timers/promises", "setTimeout")}(1100);`,
      ];
    },
  },
  {
    expression:
      "l'auth_time transmis au fournisseur de service est identique à l'auth_time mémorisé",
    code: (t) => {
      if (!t.memory.authTime) throw new Error("no auth_time is memorized");
      return idTokenAssertion(
        t,
        (idToken) =>
          `assert.equal(${idToken}.auth_time, ${t.memory.authTime});`,
      );
    },
  },
  {
    expression: "je révoque le token ProConnect",
    code: (t) => {
      const journey = t.connected();
      const tokens = t.tokens(journey);
      const tokenRequest = t.request("tokenRequest");
      const revocation = t.fresh("revocation");
      t.memory.revocation = revocation;
      t.memory.accessToken = `${journey.vars.token}.body.access_token`;
      const request = `await ${t.agent(journey)}.post("/api/v2/token/revocation").type("form").send({ client_id: ${journey.serviceProvider.isDefault ? `${tokenRequest}.client_id` : `${t.seed(journey)}.key`}, client_secret: ${tokenRequest}.client_secret, token: ${t.memory.accessToken} });`;
      return [
        ...tokens,
        () =>
          t.memory.checkedRevocation === revocation
            ? `const ${revocation} = ${request}`
            : request,
      ];
    },
  },
  {
    expression: "le token ProConnect est révoqué",
    code: (t) => {
      if (!t.memory.revocation) throw new Error("no token is revoked");
      t.assertsRoute("POST /api/v2/token/revocation");
      t.memory.checkedRevocation = t.memory.revocation;
      return `assert.equal(${t.memory.revocation}.status, 200);`;
    },
  },
  {
    expression: "je redemande les informations de l'usager",
    code: (t) => {
      const journey = t.connected();
      const lines = t.refetchUserinfo(journey);
      t.memory.userinfoAgain = journey.vars.userinfo;
      return lines;
    },
  },
  {
    expression: /je vois l'erreur "([^"]+)"/,
    code: (t, error) => {
      if (t.literal(error) !== "WWWAuthenticateChallengeError") {
        const response = t.response({ page: "*" });
        const interactionError = t.import("#testing", "interactionError");
        const expected = t.value(error);
        return () =>
          `assert.equal(${interactionError}(${response()}.text), ${expected.src});`;
      }
      const userinfo = t.memory.userinfoAgain;
      if (!userinfo) throw new Error("no userinfo is requested again");
      t.assertsRoute("GET /api/v2/userinfo");
      return [
        `assert.equal(${userinfo}.status, 401);`,
        `assert.match(${userinfo}.headers["www-authenticate"], /^Bearer /);`,
      ];
    },
  },
  {
    expression:
      "le fournisseur de service demande l'accès aux données au fournisseur de données",
    code: (t) => {
      t.connected();
    },
  },
  {
    expression:
      "le fournisseur de données vérifie l'access token fourni par le fournisseur de service",
    code: (t) => {
      const journey = t.connected();
      const tokens = t.tokens(journey);
      const introspection = t.fresh("introspection");
      t.memory.tokenIntrospection = t.fresh("tokenIntrospection");
      t.assertsRoute("POST /api/v2/token/introspection");
      return [
        ...tokens,
        `const ${introspection} = await ${t.agent(journey)}.post("/api/v2/token/introspection").type("form").set({ Accept: "application/token-introspection+jwt" }).send({ ...${t.request("tokenIntrospectionRequest")}, token: ${journey.vars.token}.body.access_token });`,
        `const ${t.memory.tokenIntrospection} = ${t.import("#testing", "introspectionClaims")}(${introspection}.text);`,
      ];
    },
  },
  {
    expression:
      "le fournisseur de service ne fournit pas le paramètre code_challenge_method",
    code: (t) => t.setQuery("code_challenge_method", () => "undefined"),
  },
  {
    expression:
      "le fournisseur de service utilise le paramètre code_challenge_method {string}",
    code: (t, method) => {
      const value = t.value(method);
      t.setQuery("code_challenge_method", () => value.src);
    },
  },
];
