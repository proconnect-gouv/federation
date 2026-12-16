import { escapeRegExp, isPlainObject, mapValues, pickBy } from "lodash";
import { type Db, MongoClient } from "mongodb";
import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import type { Agent, Response } from "supertest";

import {
  type IdentityProviderAnswer,
  loginAtIdentityProvider,
  logoutAtIdentityProvider,
} from "#mocks/oidc-client";
import { serviceProviders } from "#seed/service-providers";
import {
  attribute,
  clearCookies,
  cookieValue,
  elementsByRole,
  fieldOf,
  formOf,
  jwtPayload,
  linkHref,
  logoutForm,
  optionOf,
  pageText,
  type Role,
  textByAriaLabel,
} from "./page-readers";
import {
  AtInteraction,
  type AtServiceProvider,
  type ServiceProviderQuery,
} from "./service-provider-journey";
import { TestingBench, type TestingBenchBuilder } from "./test-bench";

export const essentialAcr = (...acr: string[]) => ({
  id_token: {
    acr: {
      essential: true,
      ...(acr.length === 1 && { value: acr[0] }),
      ...(acr.length > 1 && { values: acr }),
    },
  },
});

type Captured = string | number;

type RoleLocator = { role: Role; name: string };

type Browser = {
  agent?: Agent;
  fields?: Record<string, string>;
  idTokens?: Record<string, string>;
  response?: Response;
  serviceProvider?: AtServiceProvider;
  url?: string;
};

type State = {
  bench?: TestingBench;
  captures: Record<string, Captured>;
  clock?: typeof mock.timers;
  failedStep?: string;
  mongo?: MongoClient;
};

type ExpectedResponse = {
  body?: object;
  headers?: Record<string, string | null>;
  status?: number;
};

export type Actor = ReturnType<typeof createActor>;

// A spec's own `it` may act on any of these (empty Redis, edit a provider),
// and checks only what the app puts out: responses, events, mails, outbound
// requests. A check on Redis or Mongo needs a reason the next request cannot
// show.
type ScenarioContext = {
  I: Actor;
  bench: TestingBench;
  events: TestingBench["events"];
  fakeFetch: Pick<TestingBench, "requests" | "unrouted">;
  mails: TestingBench["mails"];
  mongo: Db;
  redis: TestingBench["redis"];
  session: (name: string) => Actor;
};

type ScenarioBody = (context: ScenarioContext) => void;

// The body runs before the bench boots: each context entry reaches the live
// object only when a step or an `it` touches it
function late<T extends object>(resolve: () => T): T {
  return new Proxy({} as T, {
    get(_, key) {
      const target = resolve();
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

type ScenarioOptions = {
  bench?: (builder: TestingBenchBuilder) => TestingBenchBuilder;
};

// https://codecept.io/basics/#writing-tests; the options shape the seeded
// bench the scenario boots, like CodeceptJS's `Scenario(title, options, fn)`
export function Scenario(title: string, body: ScenarioBody): void;
export function Scenario(
  title: string,
  options: ScenarioOptions,
  body: ScenarioBody,
): void;
export function Scenario(
  title: string,
  ...[options, body]: [ScenarioBody] | [ScenarioOptions, ScenarioBody]
) {
  const { bench = (builder) => builder } =
    typeof options === "function" ? {} : options;
  const run = typeof options === "function" ? options : body;
  describe(title, () => {
    const state: State = {
      captures: {},
    };
    before(async () => {
      state.bench = await bench(
        TestingBench.create().withDevelopmentSeed(),
      ).start();
      state.mongo = await MongoClient.connect(state.bench.mongo.getUri());
    });
    after(async () => {
      state.clock?.[Symbol.dispose]();
      await state.mongo?.close();
      await state.bench?.[Symbol.asyncDispose]();
    });
    const live = () => {
      if (state.failedStep) throw new Error(`skipped: "${state.failedStep}"`);
      if (!state.bench || !state.mongo) throw new Error("no bench yet");
      return { bench: state.bench, mongo: state.mongo };
    };
    const actors: Record<string, Actor> = {};
    // https://codecept.io/basics/#multiple-sessions, as an actor: each one
    // is a browser with its own cookies and page; captures are shared, so
    // one browser reads what the other got
    const session = (name: string) =>
      (actors[name] ??= createActor(state, name));
    run?.({
      I: session("default"),
      session,
      bench: late(() => live().bench),
      events: late(() => live().bench.events),
      fakeFetch: late(() => live().bench),
      mails: late(() => live().bench.mails),
      mongo: late(() => live().mongo.db()),
      redis: late(() => live().bench.redis),
    });
  });
}

const PLACEHOLDER = /<(\w+)>/g;

const placeholder = (value: unknown) =>
  typeof value === "string" ? /^<(\w+)>$/.exec(value)?.[1] : undefined;

function onlyKeysOf(expected: unknown, actual: unknown): unknown {
  if (!isPlainObject(expected) || !isPlainObject(actual)) return actual;
  const [want, got] = [expected, actual] as Record<string, unknown>[];
  return Object.fromEntries(
    Object.keys(want).map((key) => [key, onlyKeysOf(want[key], got[key])]),
  );
}

function resolve(
  expected: unknown,
  actual: unknown,
  seen: [string, Captured][],
): unknown {
  const name = placeholder(expected);
  if (name && (typeof actual === "string" || typeof actual === "number")) {
    seen.push([name, actual]);
    return actual;
  }
  if (typeof expected === "string" && typeof actual === "string") {
    const found = segments(expected, actual);
    if (!found) return expected;
    seen.push(...found);
    return actual;
  }
  if (!isPlainObject(expected) || !isPlainObject(actual)) return expected;
  const got = actual as Record<string, unknown>;
  return mapValues(expected as object, (value, key) =>
    resolve(value, got[key], seen),
  );
}

// `actual` is `pattern` where each `<name>` inside it stands for one URL
// segment or value; returns the values captured, or nothing on a mismatch
function segments(pattern: string, actual: string) {
  const parts = pattern.split(/<(\w+)>/);
  if (parts.length === 1) return;
  const found = new RegExp(
    `^${parts.map((part, index) => (index % 2 ? "([^/?#&]+)" : escapeRegExp(part))).join("")}$`,
  ).exec(actual);
  return found
    ? parts
        .filter((_, index) => index % 2)
        .map((name, index): [string, Captured] => [name, found[index + 1]])
    : undefined;
}

// `actual` holds `expected` on the keys `expected` lists. A string that is a
// `<name>` matches any string or number and captures it; a `<name>` inside a
// string matches one segment; a name captured before must come back with the
// same value.
function seeMatching(
  actual: unknown,
  expected: unknown,
  what: string,
  captures: Record<string, Captured>,
  seen: [string, Captured][] = [],
) {
  const projected = onlyKeysOf(expected, actual);
  assert.deepStrictEqual(projected, resolve(expected, projected, seen), what);
  for (const [name, value] of seen)
    assert.equal(value, captures[name] ?? value, `<${name}> changed`);
  Object.assign(captures, Object.fromEntries(seen));
}

const label = (name: string, args: unknown[]) =>
  [
    "I",
    name.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`),
    ...args.map((arg) =>
      JSON.stringify(arg, (_, value) =>
        value instanceof URLSearchParams
          ? Object.fromEntries(value)
          : value === undefined
            ? "undefined"
            : value,
      ),
    ),
  ].join(" ");

// Each step is its own `it`, so the reporter prints the scenario as a list
// of sentences, and a spec adds its own `it` between steps when it needs to.
function createActor(state: State, name: string) {
  const page: Browser = {};
  const need = <T>(value: T | undefined, what: string): T => {
    if (state.failedStep) throw new Error(`skipped: "${state.failedStep}"`);
    if (value === undefined) throw new Error(`no ${what} yet`);
    return value;
  };

  const step = <A extends unknown[]>(
    verb: string,
    run: (...args: A) => unknown,
  ) =>
    function call(...args: A) {
      const title = [name === "default" ? "" : `[${name}]`, label(verb, args)]
        .join(" ")
        .trim();
      it(title, async () => {
        page.agent ??= name === "default" ? bench().agent : bench().newAgent();
        try {
          await run(...args);
        } catch (error) {
          state.failedStep ??= title;
          throw error;
        }
      });
    };

  const bench = () => need(state.bench, "bench");
  const agent = () => need(page.agent, "browser");
  const response = () => need(page.response, "response");
  const grab = (name: string) => need(state.captures[name], `<${name}>`);
  const fill = (text: string) =>
    text.replace(PLACEHOLDER, (_, name: string) => String(grab(name)));
  const serviceProvider = () => need(page.serviceProvider, "service provider");
  const seedOf = (sp: AtServiceProvider) =>
    need(
      Object.values(serviceProviders).find(
        ({ key }) => key === sp.query.client_id,
      ),
      `seeded service provider ${sp.query.client_id}`,
    );

  // `<name>` in the path stands for one segment; `query` is matched like
  // `seeMatching`, `null` for a param the redirect does not carry, and an
  // object is compared whole with the param read from JSON. A local location
  // is requested, an outside one becomes the current url. `fresh` names are
  // captured anew.
  async function follow(
    pattern: string,
    query: Record<string, unknown> = {},
    fresh: string[] = [],
  ) {
    for (const name of fresh) delete state.captures[name];
    const { status, headers } = response();
    const location = headers.location?.replace(
      /^http:\/\/127\.0\.0\.1:\d+/,
      "",
    );
    assert.ok(
      location && status >= 300 && status < 400,
      `expected a redirect to ${pattern}, got ${status}`,
    );
    const [path, search = ""] = location.split("?");
    const found = pattern === path ? [] : segments(pattern, path);
    assert.ok(found, `expected a redirect to ${pattern}, got ${path}`);
    const params = new URLSearchParams(search);
    for (const [key, expected] of Object.entries(query))
      if (isPlainObject(expected))
        assert.deepStrictEqual(
          JSON.parse(params.get(key) ?? "null"),
          expected,
          `${key} of the redirect to ${pattern}`,
        );
    const listed = pickBy(query, (expected) => !isPlainObject(expected));
    seeMatching(
      mapValues(listed, (_, key) => params.get(key)),
      listed,
      `query of the redirect to ${pattern}`,
      state.captures,
      found,
    );
    if (location.startsWith("/")) page.response = await agent().get(location);
    else page.url = location;
  }

  async function authenticate(answer: IdentityProviderAnswer) {
    const { code, state: idpState } = loginAtIdentityProvider(
      need(page.url, "identity provider url"),
      answer,
    );
    page.response = await agent()
      .get("/api/v2/oidc-callback")
      .query({ code, state: idpState });
  }

  async function returnToServiceProvider() {
    const sp = serviceProvider();
    await follow("/api/v2/interaction/<_uid>/verify", {}, ["_uid"]);
    await follow("/api/v2/authorize/<_uid>");
    await follow(String(sp.query.redirect_uri), { code: "<code>" }, ["code"]);
    page.response = await sp.token(String(grab("code")));
    const { id_token } = page.response.body;
    if (id_token)
      page.idTokens = {
        ...page.idTokens,
        [String(sp.query.client_id)]: id_token,
      };
  }

  const I = {
    get response() {
      return response();
    },
    get url() {
      return need(page.url, "outside url");
    },
    grab,
    // https://codecept.io/web-api/#grabtextfromall: the accessible names of
    // every element with `role`, in page order
    grabTextFromAll: ({ role }: { role: Role }) =>
      elementsByRole(response().text, role).map(({ name }) => name),
    // https://codecept.io/web-api/#grabattributefrom
    grabAttributeFrom: ({ role, name }: RoleLocator, attributeName: string) =>
      need(
        attribute(
          need(
            elementsByRole(response().text, role).find(
              (element) => element.name === name,
            ),
            `${role} "${name}"`,
          ).tag,
          attributeName,
        ),
        `${attributeName} of ${role} "${name}"`,
      ),

    // Not in CodeceptJS: the ProConnect journey, in one browser across
    // service providers
    amOnServiceProvider: step(
      "amOnServiceProvider",
      (query: ServiceProviderQuery, seed?: keyof typeof serviceProviders) => {
        page.serviceProvider = bench().visitServiceProvider(query, {
          agent: agent(),
          serviceProvider: seed,
        });
      },
    ),
    clickProConnect: step("clickProConnect", async () => {
      page.response = await serviceProvider().authorize();
    }),
    follow: step(
      "follow",
      (pattern: string, query: Record<string, unknown> = {}) =>
        follow(pattern, query),
    ),
    continueWithEmail: step("continueWithEmail", async (email: string) => {
      const interaction = new AtInteraction(agent(), response());
      page.response = (await interaction.continueWithEmail(email)).response;
    }),
    authenticateAtIdentityProvider: step(
      "authenticateAtIdentityProvider",
      authenticate,
    ),
    // Back to the service provider through verify and the authorize resume,
    // each redirect checked, then the service provider exchanges its code
    // for tokens
    returnToServiceProvider: step(
      "returnToServiceProvider",
      returnToServiceProvider,
    ),
    signInAtIdentityProvider: step(
      "signInAtIdentityProvider",
      async (answer: IdentityProviderAnswer) => {
        await authenticate(answer);
        await returnToServiceProvider();
      },
    ),
    // The service provider's logout button, with its last id_token
    clickLogout: step("clickLogout", async () => {
      const sp = serviceProvider();
      page.response = await agent()
        .get("/api/v2/session/end")
        .query({
          id_token_hint: need(
            page.idTokens?.[String(sp.query.client_id)],
            "id_token",
          ),
          post_logout_redirect_uri: seedOf(sp).post_logout_redirect_uris[0],
        });
    }),
    logoutAtIdentityProvider: step("logoutAtIdentityProvider", async () => {
      const callback = logoutAtIdentityProvider(
        need(page.url, "identity provider url"),
      );
      page.response = await agent().get(
        `${callback.pathname}${callback.search}`,
      );
    }),
    confirmLogout: step("confirmLogout", async () => {
      const form = need(logoutForm(response().text), "logout form");
      page.response = await agent()
        .post(form.action)
        .type("form")
        .send({ ...form.fields, logout: "yes" });
    }),
    // https://codecept.io/web-api/#checkoption: the option labelled `label`
    // on the current page goes with the next `click`
    checkOption: step("checkOption", (label: string) => {
      const { name, value } = need(
        optionOf(response().text, label),
        `"${label}" option`,
      );
      page.fields = { ...page.fields, [name]: value };
    }),
    // https://codecept.io/web-api/#fillfield: the field whose label holds
    // `label` gets `value`, filled from captures, on the next `click`
    fillField: step("fillField", (label: string, value: string) => {
      const name = need(fieldOf(response().text, label), `"${label}" field`);
      page.fields = { ...page.fields, [name]: fill(value) };
    }),
    // https://codecept.io/web-api/#click: submits the current page's form
    // holding the button labelled `label`, with its hidden fields, the
    // checked options, the filled fields and `fields` (filled from
    // captures), never following the redirect; with no such button, follows
    // the local link labelled `label`
    click: step(
      "click",
      async (label: string, fields: Record<string, string> = {}) => {
        const form = formOf(response().text, label);
        if (form === undefined) {
          const href = need(
            linkHref(response().text, label),
            `"${label}" button or link`,
          );
          assert.ok(href.startsWith("/"), `"${label}" leaves for ${href}`);
          page.response = await agent().get(href);
          return;
        }
        const values = {
          ...form.fields,
          ...page.fields,
          ...mapValues(fields, (value) => fill(value)),
        };
        page.fields = undefined;
        page.response =
          form.method === "post"
            ? await agent().post(form.action).type("form").send(values)
            : await agent().get(form.action).query(values);
      },
    ),
    // https://codecept.io/web-api/#wait, on the clock the app reads
    wait: step("wait", (seconds: number) => {
      const now = Date.now() + seconds * 1000;
      state.clock?.[Symbol.dispose]();
      mock.timers.enable({ apis: ["Date"], now });
      state.clock = mock.timers;
    }),

    // https://developer.mozilla.org/docs/Web/API/Window/fetch, never
    // following redirects; `<name>` in the url and the body is filled
    fetch: step("fetch", async (input: string, init: RequestInit = {}) => {
      const body =
        init.body instanceof URLSearchParams
          ? new URLSearchParams(
              [...init.body].map(([key, value]) => [key, fill(value)]),
            )
          : typeof init.body === "string"
            ? fill(init.body)
            : init.body;
      const request = new Request(new URL(fill(input), "http://bench"), {
        ...init,
        body,
        headers: Object.fromEntries(
          [...new Headers(init.headers)].map(([name, value]) => [
            name,
            fill(value),
          ]),
        ),
      });
      const pending = agent()
        [request.method.toLowerCase() as "get"](
          request.url.slice("http://bench".length),
        )
        .set(Object.fromEntries(request.headers));
      page.response = request.body
        ? await pending.send(await request.text())
        : await pending;
    }),

    // https://codecept.io/web-api/#see: the page's visible text
    see: step("see", (text: string) => {
      const visible = pageText(response().text);
      assert.ok(visible.includes(text), `"${text}" not in "${visible}"`);
    }),
    dontSee: step("dontSee", (text: string) => {
      assert.ok(!pageText(response().text).includes(text), `"${text}" seen`);
    }),
    // https://codecept.io/locators/#aria-locators: an element found by its
    // role and accessible name, as a screen reader finds it
    seeElement: step("seeElement", ({ role, name }: RoleLocator) => {
      const names = elementsByRole(response().text, role).map(
        (element) => element.name,
      );
      assert.ok(
        names.includes(name),
        `no ${role} "${name}" in ${JSON.stringify(names)}`,
      );
    }),
    dontSeeElement: step("dontSeeElement", ({ role, name }: RoleLocator) => {
      assert.ok(
        !elementsByRole(response().text, role).some(
          (element) => element.name === name,
        ),
        `${role} "${name}" seen`,
      );
    }),
    // https://codecept.io/web-api/#seenumberofelements
    seeNumberOfElements: step(
      "seeNumberOfElements",
      ({ role, name }: RoleLocator, count: number) => {
        assert.equal(
          elementsByRole(response().text, role).filter(
            (element) => element.name === name,
          ).length,
          count,
          `${role} "${name}"`,
        );
      },
    ),
    // Not in CodeceptJS: in the last mail sent to `to`, the element whose
    // aria-label is `name` holds `text`, matched like any expectation, so
    // `<name>` captures it
    seeInEmail: step(
      "seeInEmail",
      (to: string, { name }: { name: string }, text: string) => {
        const mail = need(
          bench().mails.findLast((sent) => sent.to === to),
          `mail to ${to}`,
        );
        const what = `"${name}" in the mail to ${to}`;
        seeMatching(
          need(mail.html && textByAriaLabel(mail.html, name), what),
          text,
          what,
          state.captures,
        );
      },
    ),
    clearCookie: step("clearCookie", () => clearCookies(agent())),
    // https://codecept.io/web-api/#seecookie; a `value` is matched like any
    // expectation, so `<name>` captures it
    seeCookie: step("seeCookie", (name: string, value?: string) => {
      const actual = cookieValue(agent(), name);
      assert.ok(actual, `no cookie ${name}`);
      if (value) seeMatching(actual, value, `cookie ${name}`, state.captures);
    }),

    // A response like `new Response(body, { status, headers })`, matched on
    // what it lists; a `null` header is absent
    seeResponse: step(
      "seeResponse",
      ({ body, headers, status }: ExpectedResponse) => {
        const actual = response();
        seeMatching(
          {
            ...(status !== undefined && { status: actual.status }),
            ...(headers && {
              headers: mapValues(
                headers,
                (_, name) => actual.headers[name.toLowerCase()] ?? null,
              ),
            }),
            ...(body && { body: actual.body }),
          },
          {
            ...(status !== undefined && { status }),
            ...(headers && { headers }),
            ...(body && { body }),
          },
          "response",
          state.captures,
        );
      },
    ),

    // Not in CodeceptJS: what the service provider got
    seeIdTokenContains: step("seeIdTokenContains", (expected: object) =>
      seeMatching(
        jwtPayload(response().body.id_token),
        expected,
        "id_token payload",
        state.captures,
      ),
    ),
  };
  return I;
}
