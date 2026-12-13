import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { format, resolveConfig } from "prettier";
import ts from "typescript";
import { NAMED_VALUES } from "./fixtures.ts";
import { steps as apiTokenIntrospectionSteps } from "./steps/api-token-introspection-steps.ts";
import { steps as browserSteps } from "./steps/browser-steps.ts";
import { steps as contactSupportSteps } from "./steps/contact-support-steps.ts";
import { steps as cookieSteps } from "./steps/cookie-steps.ts";
import { steps as crossDeviceAuthenticationSteps } from "./steps/cross-device-authentication-steps.ts";
import { steps as emailVerificationBypassSteps } from "./steps/email-verification-bypass-steps.ts";
import { steps as emailVerificationSteps } from "./steps/email-verification-steps.ts";
import { steps as exploitCommonSteps } from "./steps/exploit-common-steps.ts";
import { steps as exploitConnectionSteps } from "./steps/exploit-connection-steps.ts";
import { steps as exploitIdpFormSteps } from "./steps/exploit-idp-form-steps.ts";
import { steps as exploitIdpListSteps } from "./steps/exploit-idp-list-steps.ts";
import { steps as identityProviderSteps } from "./steps/identity-provider-steps.ts";
import { steps as interactionIdpSelectionSteps } from "./steps/interaction-idp-selection-steps.ts";
import { steps as interactionSteps } from "./steps/interaction-steps.ts";
import { steps as localLogSteps } from "./steps/local-log-steps.ts";
import { steps as rieIdpWarningSteps } from "./steps/rie-idp-warning-steps.ts";
import { steps as serviceProviderSteps } from "./steps/service-provider-steps.ts";
import { steps as simulatedBrowserSteps } from "./steps/simulated-browser-steps.ts";
import { steps as technicalErrorSteps } from "./steps/technical-error-steps.ts";

const BACK = resolve(import.meta.dirname, "../..");
const ROOT = resolve(BACK, "..");
const QUALITY = join(ROOT, "quality");
const CYPRESS = join(QUALITY, "cypress");
const INTEGRATION = join(CYPRESS, "integration");
const SUPPORT = join(CYPRESS, "support");
const FIXTURES = join(CYPRESS, "fixtures/fca-low");
const OUT = join(BACK, "test/integration");
const SOURCE_URL = "https://github.com/proconnect-gouv/federation/blob";
const RELEASE_TAG = "pc-499";
const ROUTE_FILES: Record<string, string> = {
  "GET /api/v2/authorize/:uid": "authorize-resume",
};
const STEP_FUNCTIONS = ["Given", "When", "Then", "Step"];
const SKIPPED_TAGS = ["@ignore", "@ignoreDocker"];
const KEPT_FEATURES: Record<string, string> = {
  "usager/connexion-acr-pci.feature":
    "ProConnect Identité is a separate app the bench does not boot",
  "usager/connexion-local-storage.feature": "localStorage lives in the browser",
  "usager/connexion-proconnect-identite.feature":
    "ProConnect Identité is a separate app the bench does not boot",
};
const DROPPED_SCENARIOS: Record<string, string> = {
  "usager/reconciliation-pci.feature: Epilogue - nettoyage":
    "undoes state the per-test bench never shares",
};
const KEPT_SCENARIOS: Record<string, string> = {
  "usager/connexion-fi.feature: Affichage d'une erreur technique lorsque le FI n'est pas joignable":
    "the bench cannot make the identity provider unreachable (owner: stays in cypress)",
  "usager/connexion-usager-multi-fi.feature: Connexion d'un usager au FI <idpLabel>":
    "form-validation.js sets the button state in the browser",
  "usager/connexion-usager.feature: Connexion d'un usager - domaine email attaché <idpDescription>":
    "the outline varying <email> gets a hand-written spec",
  "usager/hybridge.feature: Test de l'hybridge en intégration":
    "needs the real RMQ broker",
};
const KEPT_STEPS: { pattern: RegExp; reason: string }[] = [
  { pattern: /^je reviens en arrière$/, reason: "browser history" },
  {
    pattern:
      /^je clique sur la checkbox "Mémoriser mon adresse sur cet appareil"$/,
    reason: "localStorage (email-fca.js)",
  },
  {
    pattern: /^je clique sur la suggestion d'email corrigé$/,
    reason: "email-suggestion.js fills the field",
  },
  {
    pattern: /^le fournisseur d'identité "[^"]+" est sélectionné$/,
    reason: "localStorage (multifi-preselection.js)",
  },
];

const fromQuality = createRequire(join(QUALITY, "package.json"));
const Gherkin = fromQuality("@cucumber/gherkin");
const { IdGenerator } = fromQuality("@cucumber/messages");
const { CucumberExpression, ParameterTypeRegistry, RegularExpression } =
  fromQuality("@cucumber/cucumber-expressions");
const registry = new ParameterTypeRegistry();

class Code {
  readonly src: string;
  constructor(src: string) {
    this.src = src;
  }
}

export type Line = string | (() => string);

export interface StepEntry {
  expression: string | RegExp;
  code: (t: Test, ...args: string[]) => Line | Line[] | void;
}

export type StageName =
  "identityProvider" | "interaction" | "page" | "signedIn";

interface Stage {
  name: StageName;
  objectUsed: boolean;
  raw: boolean;
  responseUsed: boolean;
  route: string | undefined;
  variable: string;
}

export interface ServiceProvider {
  isDefault: boolean;
  key: string;
  userinfoSigned: boolean;
}

export interface IdentityProvider {
  hasSiret: boolean;
  isDefault: boolean;
  isMfaCompliant: boolean;
  key: string;
}

export interface Journey {
  acrRequest:
    { key: "acr_values" | "value" | "values"; raw: string } | undefined;
  agent: string | undefined;
  answer: Record<string, unknown>;
  bare: boolean;
  browser: string | undefined;
  claims: Record<string, unknown> | undefined;
  email: string | undefined;
  identityProvider: IdentityProvider | undefined;
  loggedOut: string | undefined;
  pkce: boolean;
  query: { comments: string[]; key: string; value: () => string }[];
  serviceProvider: ServiceProvider;
  stages: Stage[];
  variable: string;
  vars: Record<string, string>;
  xdaRequests: boolean;
}

type Row = { line: number; values: Record<string, string> };

type KeywordType = "Action" | "Context" | "Outcome";

const identifier = /^[A-Za-z_$][\w$]*$/;
const placeholder = /<([^<>]+)>/g;

const property = (key: string) =>
  identifier.test(key) ? key : JSON.stringify(key);

const member = (object: string, key: string) =>
  identifier.test(key)
    ? `${object}.${key}`
    : `${object}[${JSON.stringify(key)}]`;

function js(value: unknown): string {
  if (value instanceof Code) return value.src;
  if (value === undefined) return "undefined";
  if (typeof value === "string" && Object.hasOwn(NAMED_VALUES, value))
    return NAMED_VALUES[value];
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(js).join(", ")}]`;
  return `{ ${Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .map(([key, v]) => `${property(key)}: ${js(v)}`)
    .join(", ")} }`;
}

const escapeTemplate = (text: string) => text.replace(/[`\\$]/g, "\\$&");

export class Test {
  readonly derived = new Map<string, string[]>();
  readonly imports = new Map<string, Set<string>>();
  readonly journeys: Journey[] = [];
  readonly routes: { keywordType: KeywordType; route: string }[] = [];
  readonly rows: Row[] | undefined;
  readonly scenarioLine: number;
  readonly warnings: { line: number; message: string }[] = [];
  account: Record<string, unknown> = {};
  browser: string | undefined;
  readonly browsers = new Map<string, string | undefined>();
  readonly sessions = new Map<string | undefined, IdentityProvider>();
  keywordType: KeywordType = "Context";
  readonly memory: Record<string, string> = {};
  looseComments: { hoisted: boolean; text: string[] }[] = [];
  looseJourney: Journey | undefined;
  pendingComment: string[] = [];
  prelude: Line[] = [];
  #page: Journey | undefined;
  readonly #names = new Set<string>();

  constructor(rows: Row[] | undefined, scenarioLine: number) {
    this.rows = rows;
    this.scenarioLine = scenarioLine;
    this.import("#testing", "TestingBench");
  }

  get columns() {
    return Object.keys(this.rows?.[0]?.values ?? {});
  }

  get page() {
    if (!this.#page)
      throw new Error("the service provider page is not visited");
    return this.#page;
  }

  code(src: string) {
    return new Code(src);
  }

  jwtPayload(jwt: string) {
    return `${this.import("#testing", "jwtPayload")}(${jwt})`;
  }

  js(value: unknown) {
    return js(value);
  }

  member(object: string, key: string) {
    return member(object, key);
  }

  fresh(base: string) {
    let name = base;
    for (let n = 2; this.#names.has(name); n++) name = `${base}${n}`;
    this.#names.add(name);
    return name;
  }

  import(module: string, name: string) {
    const names = this.imports.get(module) ?? new Set<string>();
    names.add(name);
    this.imports.set(module, names);
    return name;
  }

  request(name: string) {
    return this.import("#testing", name);
  }

  literal(raw: string) {
    if (raw.match(placeholder))
      throw new Error(`"${raw}" must not vary between example rows`);
    return raw;
  }

  column(name: string) {
    if (!this.columns.includes(name))
      throw new Error(`<${name}> is not an example column`);
    return member("row", name);
  }

  value(raw: string) {
    if (!raw.match(placeholder)) return new Code(js(raw));
    const whole = /^<([^<>]+)>$/.exec(raw);
    if (whole) return new Code(this.column(whole[1]));
    return new Code(
      `\`${escapeTemplate(raw).replace(placeholder, (_, name) => `\${${this.column(name)}}`)}\``,
    );
  }

  rowsOf(raw: string) {
    if (!raw.match(placeholder) || !this.rows)
      return [{ line: this.scenarioLine, value: raw }];
    return this.rows.map(({ line, values }) => ({
      line,
      value: raw.replace(placeholder, (match, c) => values[c] ?? match),
    }));
  }

  derive(name: string, raw: string, compute: (value: string) => unknown) {
    if (!raw.match(placeholder) || !this.rows)
      return new Code(js(compute(this.literal(raw))));
    const sources = this.rowsOf(raw).map(({ value }) => js(compute(value)));
    if (new Set(sources).size === 1) return new Code(sources[0]);
    const column = this.columns.find((c) =>
      this.rows?.every(
        ({ values }, i) => JSON.stringify(values[c]) === sources[i],
      ),
    );
    if (column) return new Code(member("row", column));
    let key = name;
    for (let n = 2; this.derived.has(key) || this.columns.includes(key); n++) {
      if (this.derived.get(key)?.every((s, i) => s === sources[i]))
        return new Code(member("row", key));
      key = `${name}${n}`;
    }
    this.derived.set(key, sources);
    return new Code(member("row", key));
  }

  assertIdpAcrs(response: () => string, expected: unknown): Line[] {
    const request = this.fresh("idpRequest");
    const idpAuthorization = this.import("#testing", "idpAuthorization");
    return [
      () =>
        `const ${request} = ${idpAuthorization}(${response()}.headers.location);`,
      `assert.deepEqual({ acr_values: ${request}.acr_values, claims: ${request}.claims }, ${js(expected)});`,
    ];
  }

  warn(line: number, message: string) {
    this.warnings.push({ line, message });
  }

  takeComment() {
    const comment = this.pendingComment;
    this.pendingComment = [];
    return comment;
  }

  looseComment(text: string[]): Line {
    const comment = { hoisted: false, text };
    this.looseComments.push(comment);
    return () => (comment.hoisted ? "" : text.join("\n"));
  }

  #hoistLooseComments(journey: Journey) {
    if (journey !== this.looseJourney) return [];
    const comments = this.looseComments.flatMap((comment) => {
      comment.hoisted = true;
      return comment.text;
    });
    this.looseComments = [];
    return comments;
  }

  visit(serviceProvider: ServiceProvider, bare = false): Line {
    const journey: Journey = {
      acrRequest: undefined,
      agent: this.browser && this.browsers.get(this.browser),
      answer: {},
      bare,
      browser: this.browser,
      claims: undefined,
      email: undefined,
      identityProvider: undefined,
      loggedOut: undefined,
      pkce: false,
      query: [],
      serviceProvider,
      stages: [],
      variable: this.fresh("serviceProvider"),
      vars: {},
      xdaRequests: false,
    };
    this.journeys.push(journey);
    this.#page = journey;
    const options = [
      ...(journey.agent ? [`agent: ${journey.agent}`] : []),
      ...(serviceProvider.isDefault
        ? []
        : [`serviceProvider: ${JSON.stringify(serviceProvider.key)}`]),
    ];
    const rest = options.length ? `, { ${options.join(", ")} }` : "";
    return () =>
      !journey.stages.length || journey.bare
        ? ""
        : journey.query.length
          ? `const ${journey.variable} = bench.visitServiceProvider({\n${journey.query
              .map(({ comments, key, value }) =>
                [...comments, `${property(key)}: ${value()},`].join("\n"),
              )
              .join("\n")}\n}${rest});`
          : `const ${journey.variable} = bench.visitServiceProvider(${rest ? `{}${rest}` : ""});`;
  }

  useBrowser(name: string): Line[] {
    this.browser = name;
    this.#page = this.journeys.findLast((j) => j.browser === name);
    if (this.browsers.has(name)) return [];
    if (!this.browsers.size) {
      this.browsers.set(name, undefined);
      return [];
    }
    const agent = this.fresh(
      `${name.toLowerCase().replace(/\W+(\w)?/g, (_, c = "") => c.toUpperCase())}Browser`,
    );
    this.browsers.set(name, agent);
    return [`const ${agent} = bench.newAgent();`];
  }

  get hasPage() {
    return this.#page !== undefined;
  }

  navigate(route: string, call: (journey: Journey) => string): Line {
    if (!this.#page)
      this.visit(
        { isDefault: true, key: "mock_sp1", userinfoSigned: false },
        true,
      );
    const journey = this.page;
    return this.advance("page", () => call(journey), { raw: true, route });
  }

  get(path: string) {
    return (journey: Journey) => {
      if (!journey.bare) return `${journey.variable}.get(${path})`;
      if (journey.agent)
        throw new Error("a bare journey on a second browser is not ported");
      return `bench.get(${path})`;
    };
  }

  submit(path: string, body: string) {
    return (journey: Journey) =>
      `${this.import("#testing", "submitForm")}({ agent: ${this.agent(journey)}, body: ${body}, path: ${path} })`;
  }

  seed(journey: Journey) {
    return member(
      this.import("#seed/service-providers", "serviceProviders"),
      journey.serviceProvider.key,
    );
  }

  editablePage() {
    const page = this.page;
    if (!page.stages.length) return page;
    this.prelude.push(this.visit(page.serviceProvider));
    return this.page;
  }

  setQuery(key: string, value: () => string) {
    const journey = this.editablePage();
    const comments = [
      ...this.#hoistLooseComments(journey),
      ...this.takeComment(),
    ];
    const existing = journey.query.find((entry) => entry.key === key);
    if (existing) {
      existing.comments.push(...comments);
      existing.value = value;
      return;
    }
    journey.query.push({ comments, key, value });
  }

  claims(update: (claims: Record<string, unknown>) => Record<string, unknown>) {
    const journey = this.editablePage();
    journey.claims = update({ ...journey.claims });
    this.setQuery("claims", () => {
      const idToken = Object.entries(journey.claims ?? {}).map(([key, v]) => [
        key,
        v === undefined ? new Code("undefined") : v,
      ]);
      return js({ id_token: Object.fromEntries(idToken) });
    });
  }

  stage(name: StageName, journey = this.page) {
    return journey.stages.findLast((stage) => stage.name === name);
  }

  ref(stage: Stage | undefined) {
    if (!stage) throw new Error("the journey has not reached this page");
    stage.objectUsed = true;
    return stage.variable;
  }

  agent(journey: Journey) {
    return journey.agent ?? "bench.agent";
  }

  get browserAgent() {
    return (this.browser && this.browsers.get(this.browser)) ?? "bench.agent";
  }

  advance(
    name: StageName,
    call: () => string,
    {
      journey = name === "interaction" ? this.editablePage() : this.page,
      raw = false,
      route,
    }: { journey?: Journey; raw?: boolean; route?: string } = {},
  ): Line {
    this.#page = journey;
    const stage: Stage = {
      name,
      objectUsed: false,
      raw,
      responseUsed: false,
      route,
      variable: this.fresh(name === "page" ? "page" : name),
    };
    journey.stages.push(stage);
    return () =>
      stage.objectUsed || (raw && stage.responseUsed)
        ? `const ${stage.variable} = await ${call()};`
        : stage.responseUsed
          ? `const { response } = await ${call()};`
          : `await ${call()};`;
  }

  responseOf(stage: Stage) {
    stage.objectUsed = true;
    return stage.raw ? stage.variable : `${stage.variable}.response`;
  }

  follow(route: string): Line {
    const journey = this.page;
    const last = journey.stages.at(-1);
    if (!last) throw new Error("no page to follow a redirect from");
    const response = this.responseOf(last);
    return this.navigate(route, this.get(`${response}.headers.location`));
  }

  response(routes: Partial<Record<StageName, string>>, journey = this.page) {
    const stage = journey.stages.at(-1);
    const route =
      stage && (routes[stage.name] === "*" ? stage.route : routes[stage.name]);
    if (!stage || !route)
      throw new Error(
        `no ${Object.keys(routes).join(" or ")} response to assert on`,
      );
    stage.responseUsed = true;
    this.routes.push({ keywordType: this.keywordType, route });
    return () =>
      stage.raw
        ? stage.variable
        : stage.objectUsed
          ? `${stage.variable}.response`
          : "response";
  }

  assertsRoute(route: string) {
    this.routes.push({ keywordType: this.keywordType, route });
  }

  connected() {
    const { key } = this.page.serviceProvider;
    const journey = this.journeys.findLast(
      (j) =>
        j.browser === this.browser &&
        j.serviceProvider.key === key &&
        ["interaction", "page", "signedIn"].includes(
          j.stages.at(-1)?.name ?? "",
        ),
    );
    if (!journey)
      throw new Error("the service provider holds no authorization code");
    return journey;
  }

  #var(journey: Journey, name: string, lines: (variable: string) => Line[]) {
    if (journey.vars[name]) return [];
    journey.vars[name] = this.fresh(name);
    return lines(journey.vars[name]);
  }

  tokens(journey: Journey) {
    const last = journey.stages.at(-1);
    if (!last) throw new Error("the journey has not started");
    if (journey.bare)
      throw new Error("a bare journey holds no service provider to send");
    const code =
      last.name === "signedIn" && !last.raw
        ? `${this.ref(last)}.code`
        : `${this.import("#testing", "callbackParams")}(${this.responseOf(last)}.headers.location).get("code")`;
    const extra = journey.pkce
      ? `, { code_verifier: ${this.request("tokenPkceRequest")}.code_verifier }`
      : "";
    return this.#var(journey, "token", (token) => [
      `const ${token} = await ${journey.variable}.token(${code}${extra});`,
    ]);
  }

  userinfo(journey: Journey) {
    return [
      ...this.tokens(journey),
      ...this.#var(journey, "userinfo", (userinfo) => [
        `const ${userinfo} = await ${journey.variable}.userinfo(${journey.vars.token}.body.access_token);`,
      ]),
    ];
  }

  refetchUserinfo(journey: Journey) {
    delete journey.vars.userinfo;
    return this.userinfo(journey);
  }

  userinfoClaims(journey: Journey) {
    return journey.serviceProvider.userinfoSigned
      ? this.jwtPayload(`${journey.vars.userinfo}.text`)
      : `${journey.vars.userinfo}.body`;
  }

  idToken(journey: Journey) {
    return [
      ...this.tokens(journey),
      ...this.#var(journey, "idToken", (idToken) => [
        `const ${idToken} = ${this.jwtPayload(`${journey.vars.token}.body.id_token`)};`,
      ]),
    ];
  }

  get route() {
    const route = (
      this.routes.find(({ keywordType }) => keywordType === "Outcome") ??
      this.routes[0]
    )?.route;
    if (!route) throw new Error("the scenario asserts nothing");
    return route;
  }

  finalize() {
    const destructured = this.journeys
      .flatMap((j) => j.stages)
      .filter((s) => s.responseUsed && !s.objectUsed && !s.raw);
    if (destructured.length > 1)
      for (const stage of destructured) stage.objectUsed = true;
  }
}

const matchers = [
  ...apiTokenIntrospectionSteps,
  ...browserSteps,
  ...contactSupportSteps,
  ...cookieSteps,
  ...crossDeviceAuthenticationSteps,
  ...emailVerificationBypassSteps,
  ...emailVerificationSteps,
  ...exploitCommonSteps,
  ...exploitConnectionSteps,
  ...exploitIdpFormSteps,
  ...exploitIdpListSteps,
  ...identityProviderSteps,
  ...interactionIdpSelectionSteps,
  ...interactionSteps,
  ...localLogSteps,
  ...rieIdpWarningSteps,
  ...serviceProviderSteps,
  ...simulatedBrowserSteps,
  ...technicalErrorSteps,
].map((entry) => ({
  entry,
  expression:
    typeof entry.expression === "string"
      ? new CucumberExpression(entry.expression, registry)
      : new RegularExpression(entry.expression, registry),
}));

const lookup = (text: string) =>
  matchers.flatMap(({ entry, expression }) => {
    const args: { getValue(context: null): unknown }[] | null =
      expression.match(text);
    return args
      ? [{ args: args.map((a) => String(a.getValue(null))), entry }]
      : [];
  });

type GherkinTag = { location: { line: number }; name: string };
type GherkinStep = {
  keyword: string;
  keywordType: KeywordType | "Conjunction" | "Unknown";
  location: { line: number };
  text: string;
};
type GherkinScenario = {
  examples: {
    location: { line: number };
    tableBody: { cells: { value: string }[]; location: { line: number } }[];
    tableHeader?: { cells: { value: string }[] };
    tags: GherkinTag[];
  }[];
  location: { line: number };
  name: string;
  steps: GherkinStep[];
  tags: GherkinTag[];
};
type GherkinChild = {
  background?: { steps: GherkinStep[] };
  rule?: { children: GherkinChild[] };
  scenario?: GherkinScenario;
};
type GherkinDocument = {
  comments: { location: { line: number }; text: string }[];
  feature: { children: GherkinChild[]; tags: GherkinTag[] };
};

function parseFeature(path: string) {
  const source = readFileSync(path, "utf8");
  const newId = IdGenerator.incrementing();
  const document: GherkinDocument = new Gherkin.Parser(
    new Gherkin.AstBuilder(newId),
    new Gherkin.GherkinClassicTokenMatcher(),
  ).parse(source);
  const pickles: { steps: { text: string }[] }[] = Gherkin.compile(
    document,
    path,
    newId,
  );
  return {
    document,
    source,
    stepTexts: pickles.flatMap((p) => p.steps.map((s) => s.text)),
  };
}

function scenariosOf(children: GherkinChild[]) {
  const background: GherkinStep[] = [];
  const scenarios: GherkinScenario[] = [];
  for (const child of children) {
    if (child.background) background.push(...child.background.steps);
    if (child.scenario) scenarios.push(child.scenario);
    if (child.rule) {
      const rule = scenariosOf(child.rule.children);
      scenarios.push(
        ...rule.scenarios.map((s) => ({
          ...s,
          steps: [...rule.background, ...s.steps],
        })),
      );
    }
  }
  return { background, scenarios };
}

const skippedBy = (tags: GherkinTag[]) =>
  tags.find((tag) => SKIPPED_TAGS.includes(tag.name))?.name;

type Spec = {
  blocks: { block: string; route: string }[];
  imports: Test["imports"];
};

function port(featurePath: string, sourceRef: string) {
  const { document } = parseFeature(featurePath);
  const { background, scenarios } = scenariosOf(document.feature.children);
  const comments = document.comments.map((c) => ({
    line: c.location.line,
    text: `// ${c.text.trim().replace(/^#\s?/, "")}`,
  }));
  const name = relative(INTEGRATION, featurePath);
  const url = `${SOURCE_URL}/${sourceRef}/quality/cypress/integration/${name}`;
  const ambiguous = new Set<string>();
  const blockers: string[] = [];
  const files = new Map<string, Spec>();
  let tests = 0;
  const skipped: string[] = [];
  const skippedExamples: number[] = [];
  const unmapped = new Set<string>();
  const warnings: string[] = [];
  const kept: string[] = [];
  const dropped: string[] = [];
  const ported: number[] = [];

  for (const scenario of scenarios) {
    const tags = [...document.feature.tags, ...scenario.tags];
    const where = `${name}:${scenario.location.line}`;
    const droppedBy = DROPPED_SCENARIOS[`${name}: ${scenario.name}`];
    if (droppedBy) {
      dropped.push(`${where} ${scenario.name}: ${droppedBy}`);
      ported.push(scenario.location.line);
      continue;
    }
    const keptBy =
      KEPT_FEATURES[name] ??
      KEPT_SCENARIOS[`${name}: ${scenario.name}`] ??
      KEPT_STEPS.find(({ pattern }) =>
        [...background, ...scenario.steps].some((s) => pattern.test(s.text)),
      )?.reason;
    const skippedBlocks = scenario.examples.flatMap((e) => {
      const tag = skippedBy(e.tags);
      return tag
        ? [
            {
              line: e.location.line,
              message: `${name}: ${scenario.name} (${tag}, examples at line ${e.location.line})`,
            },
          ]
        : [];
    });
    if (keptBy) {
      kept.push(`${where} ${scenario.name}: ${keptBy}`);
      for (const { line, message } of skippedBlocks) {
        skipped.push(message);
        skippedExamples.push(line);
      }
      continue;
    }
    const examples = scenario.examples.filter(
      (e) => !skippedBy([...tags, ...e.tags]),
    );
    const skippedTag =
      skippedBy(tags) ??
      (scenario.examples.length && !examples.length
        ? skippedBy(scenario.examples.flatMap((e) => e.tags))
        : undefined);
    if (skippedTag) {
      skipped.push(`${name}: ${scenario.name} (${skippedTag})`);
      ported.push(scenario.location.line);
      continue;
    }
    const steps = [...background, ...scenario.steps].map((step) => {
      const matches = lookup(step.text);
      const at = `${name}:${step.location.line} ${step.text}`;
      if (!matches.length) unmapped.add(at);
      if (matches.length > 1) ambiguous.add(`ambiguous ${at}`);
      return { match: matches.length === 1 ? matches[0] : undefined, step };
    });
    if (steps.some(({ match }) => !match)) continue;

    const rows: Row[] | undefined = examples.length
      ? examples.flatMap((e) =>
          e.tableBody.map((row) => ({
            line: row.location.line,
            values: Object.fromEntries(
              (e.tableHeader?.cells ?? []).map((cell, i) => [
                cell.value,
                row.cells[i].value,
              ]),
            ),
          })),
        )
      : undefined;
    const t = new Test(rows, scenario.location.line);
    const firstLine = scenario.tags[0]?.location.line ?? scenario.location.line;
    const lastLine =
      scenario.steps.at(-1)?.location.line ?? scenario.location.line;
    const commentsBefore = (from: number, to: number) =>
      comments.filter((c) => c.line > from && c.line < to).map((c) => c.text);
    const leading = commentsBefore(
      scenario.location.line,
      scenario.steps[0]?.location.line ?? lastLine,
    );
    const body: Line[] = [
      () =>
        `await using bench = await TestingBench.create().withDevelopmentSeed()${
          Object.keys(t.account).length
            ? `.withIdentityProviderAccount(${js(t.account)})`
            : ""
        }.start();`,
    ];
    let keywordType: KeywordType = "Context";
    let previousLine: number | undefined;
    let rendered: string[];
    let route: string;
    try {
      for (const { match, step } of steps) {
        if (
          step.keywordType !== "Conjunction" &&
          step.keywordType !== "Unknown"
        )
          keywordType = step.keywordType;
        t.keywordType = keywordType;
        if (previousLine !== undefined && scenario.steps.includes(step)) {
          const between = commentsBefore(previousLine, step.location.line);
          if (between.length) body.push(t.looseComment(between));
        }
        if (scenario.steps.includes(step)) previousLine = step.location.line;
        t.pendingComment = [`// ${step.keyword}${step.text}`];
        t.prelude = [];
        const journeys = t.journeys.length;
        const emitted = match?.entry.code(t, ...match.args);
        const lines = typeof emitted === "undefined" ? [] : [emitted].flat();
        const comment = t.takeComment();
        if (!t.prelude.length && !lines.length) {
          if (comment.length) body.push(t.looseComment(comment));
          continue;
        }
        body.push(...t.prelude, ...comment, ...lines);
        t.looseComments = [];
        t.looseJourney =
          t.journeys.length > journeys ? t.journeys.at(-1) : undefined;
      }
      if (hasTag(tags, "@hybridge") && !t.routes.length)
        throw new Error("@hybridge scenario asserts nothing the bench sees");
      t.finalize();
      route = t.route;
      rendered = body
        .map((line) => (typeof line === "string" ? line : line()))
        .filter(Boolean);
    } catch (error) {
      blockers.push(`${where} ${scenario.name}: ${(error as Error).message}`);
      continue;
    }
    for (const { line, message } of t.warnings)
      warnings.push(`${name}:${line} ${message}`);

    const file =
      ROUTE_FILES[route] ??
      route
        .split(" ")[1]
        .replace("/api/v2/", "")
        .split("/")
        .filter((s) => !s.startsWith(":"))
        .join("-");
    const it = (title: string) =>
      `it(${title}, async () => {\n${rendered.join("\n")}\n});`;
    let block: string;
    if (rows) {
      const title = t.value(scenario.name).src;
      const titled = title.startsWith("`")
        ? title
        : `\`${escapeTemplate(scenario.name)} (${t.columns
            .map((c) => `${c}=\${${member("row", c)}}`)
            .join(", ")})\``;
      const rowSources = rows.map((row, i) => {
        const fields = [
          ...Object.entries(row.values).map(
            ([key, value]) => `${property(key)}: ${JSON.stringify(value)}`,
          ),
          ...[...t.derived].map(
            ([key, sources]) => `${property(key)}: ${sources[i]}`,
          ),
        ];
        return `// Migrated from ${url}#L${firstLine}-L${row.line}\n{ ${fields.join(", ")} },`;
      });
      block = `for (const row of [\n${rowSources.join("\n")}\n]) {\n${[...leading, it(titled)].join("\n")}\n}`;
    } else {
      block = [
        `// Migrated from ${url}#L${firstLine}-L${lastLine}`,
        ...leading,
        it(JSON.stringify(scenario.name)),
      ].join("\n");
    }
    const spec = files.get(file) ?? { blocks: [], imports: new Map() };
    spec.blocks.push({ block, route });
    for (const [module, names] of t.imports)
      spec.imports.set(
        module,
        new Set([...(spec.imports.get(module) ?? []), ...names]),
      );
    files.set(file, spec);
    tests += rows?.length ?? 1;
    ported.push(scenario.location.line);
    skipped.push(...skippedBlocks.map(({ message }) => message));
  }
  return {
    ambiguous: [...ambiguous],
    blockers,
    dropped,
    files,
    kept,
    ported,
    skipped,
    skippedExamples,
    tests,
    unmapped: [...unmapped],
    warnings,
  };
}

const hasTag = (tags: GherkinTag[], name: string) =>
  tags.some((tag) => tag.name === name);

function specSource(spec: Spec) {
  const routes = [...new Set(spec.blocks.map(({ route }) => route))];
  const body = routes.map(
    (route) =>
      `describe(${JSON.stringify(route)}, () => {\n${spec.blocks
        .filter((b) => b.route === route)
        .map(({ block }) => block)
        .join("\n\n")}\n});`,
  );
  const imports = new Map(
    [...spec.imports].map(([module, names]) => [module, new Set(names)]),
  );
  for (const name of Object.values(NAMED_VALUES))
    if (body.some((text) => new RegExp(`\\b${name}\\b`).test(text)))
      imports.set("#testing", (imports.get("#testing") ?? new Set()).add(name));
  return [
    ...[...imports].map(
      ([module, names]) =>
        `import { ${[...names].sort().join(", ")} } from "${module}";`,
    ),
    'import assert from "node:assert/strict";',
    'import { describe, it } from "node:test";',
    "",
    ...body,
  ].join("\n");
}

async function prettier(path: string, source: string) {
  const options = { ...((await resolveConfig(path)) ?? {}), filepath: path };
  return format(await format(source, options), options);
}

const git = (...args: string[]) =>
  execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

function sourceRef(featurePath: string) {
  const path = relative(ROOT, featurePath);
  const working = readFileSync(featurePath, "utf8");
  const ref = [RELEASE_TAG, git("rev-parse", "origin/main").trim()].find(
    (candidate) => {
      try {
        return git("show", `${candidate}:${path}`) === working;
      } catch {
        return false;
      }
    },
  );
  if (!ref)
    throw new Error(
      `${relative(INTEGRATION, featurePath)} differs from its copy at ${RELEASE_TAG} and at origin/main: no permalink shows the ported text`,
    );
  return ref;
}

const filesUnder = (dir: string, extension: string) =>
  readdirSync(dir, { encoding: "utf8", recursive: true })
    .filter((f) => f.endsWith(extension))
    .map((f) => join(dir, f))
    .sort();

const sourceOf = (path: string, text: string) =>
  ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);

const lineOf = (source: ts.SourceFile, node: ts.Node) =>
  source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

function stepDefinitions(source: ts.SourceFile) {
  return source.statements.flatMap((statement) => {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isCallExpression(statement.expression) ||
      !ts.isIdentifier(statement.expression.expression) ||
      !STEP_FUNCTIONS.includes(statement.expression.expression.text)
    )
      return [];
    const [first] = statement.expression.arguments;
    if (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))
      return [
        {
          expression: new CucumberExpression(first.text, registry),
          statement,
        },
      ];
    if (ts.isRegularExpressionLiteral(first)) {
      const end = first.text.lastIndexOf("/");
      return [
        {
          expression: new RegularExpression(
            new RegExp(first.text.slice(1, end), first.text.slice(end + 1)),
            registry,
          ),
          statement,
        },
      ];
    }
    return [];
  });
}

type Declared = { module: string; name: string };

const isExported = (statement: ts.Statement) =>
  ts.canHaveModifiers(statement) &&
  (ts.getModifiers(statement) ?? []).some(
    (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
  );

function declarationsOf(source: ts.SourceFile) {
  return source.statements.flatMap<{ name: string; statement: ts.Statement }>(
    (statement) => {
      if (
        (ts.isFunctionDeclaration(statement) ||
          ts.isClassDeclaration(statement) ||
          ts.isEnumDeclaration(statement)) &&
        statement.name &&
        !(ts.getModifiers(statement) ?? []).some(
          (modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword,
        )
      )
        return [{ name: statement.name.text, statement }];
      if (!ts.isVariableStatement(statement)) return [];
      const [declaration, ...others] = statement.declarationList.declarations;
      return !others.length && ts.isIdentifier(declaration.name)
        ? [{ name: declaration.name.text, statement }]
        : [];
    },
  );
}

function identifiersIn(node: ts.Node, names = new Set<string>()) {
  const walk = (child: ts.Node) => {
    if (ts.isImportDeclaration(child) || ts.isExportDeclaration(child)) return;
    if (ts.isIdentifier(child)) names.add(child.text);
    ts.forEachChild(child, walk);
  };
  walk(node);
  return names;
}

function resolveModule(from: string, specifier: string) {
  if (!specifier.startsWith(".")) return undefined;
  const base = resolve(dirname(from), specifier);
  return [
    base,
    `${base}.ts`,
    `${base}.d.ts`,
    join(base, "index.ts"),
    join(base, "index.d.ts"),
  ].find((path) => path.endsWith(".ts") && existsSync(path));
}

function moduleGraph() {
  const sources = new Map(
    [
      ...filesUnder(CYPRESS, ".ts"),
      ...readdirSync(QUALITY)
        .filter((f) => f.endsWith(".ts"))
        .map((f) => join(QUALITY, f)),
      ...filesUnder(join(QUALITY, "scripts"), ".ts"),
      ...filesUnder(join(BACK, "scripts/quality-codemod"), ".ts"),
    ].map((path) => [path, sourceOf(path, readFileSync(path, "utf8"))]),
  );
  const identifiers = new Map(
    [...sources].map(([path, source]) => [path, identifiersIn(source)]),
  );
  const specifierOf = (statement: ts.Statement) =>
    (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) &&
    statement.moduleSpecifier &&
    ts.isStringLiteral(statement.moduleSpecifier)
      ? statement.moduleSpecifier.text
      : undefined;
  const targetOf = (path: string, statement: ts.Statement) => {
    const specifier = specifierOf(statement);
    return specifier === undefined ? undefined : resolveModule(path, specifier);
  };

  const exported = (
    path: string,
    name: string,
    seen = new Set<string>(),
  ): Declared | undefined => {
    const source = sources.get(path);
    if (!source || seen.has(`${path}#${name}`)) return undefined;
    seen.add(`${path}#${name}`);
    if (
      declarationsOf(source).some(
        (declaration) =>
          declaration.name === name && isExported(declaration.statement),
      )
    )
      return { module: path, name };
    for (const statement of source.statements.filter(ts.isExportDeclaration)) {
      const target = targetOf(path, statement);
      if (!statement.exportClause) {
        const found = target && exported(target, name, seen);
        if (found) return found;
        continue;
      }
      if (!ts.isNamedExports(statement.exportClause)) continue;
      const element = statement.exportClause.elements.find(
        (e) => e.name.text === name,
      );
      if (!element) continue;
      const local = element.propertyName?.text ?? name;
      return target ? exported(target, local, seen) : origin(path, local, seen);
    }
    return undefined;
  };

  const origin = (
    path: string,
    name: string,
    seen = new Set<string>(),
  ): Declared | undefined => {
    const source = sources.get(path);
    if (!source) return undefined;
    if (declarationsOf(source).some((declaration) => declaration.name === name))
      return { module: path, name };
    for (const statement of source.statements.filter(ts.isImportDeclaration)) {
      const bindings = statement.importClause?.namedBindings;
      const element =
        bindings && ts.isNamedImports(bindings)
          ? bindings.elements.find((e) => e.name.text === name)
          : undefined;
      const target = element && targetOf(path, statement);
      if (target)
        return exported(target, element.propertyName?.text ?? name, seen);
    }
    return undefined;
  };

  const same = (a: Declared | undefined, b: Declared) =>
    a?.module === b.module && a.name === b.name;

  const isUsed = (declared: Declared, own: ts.Statement[]) => {
    const source = sources.get(declared.module);
    if (
      source?.statements.some(
        (statement) =>
          !own.includes(statement) &&
          identifiersIn(statement).has(declared.name),
      )
    )
      return true;
    return [...sources].some(
      ([path, importer]) =>
        path !== declared.module &&
        importer.statements.filter(ts.isImportDeclaration).some((statement) => {
          const target = targetOf(path, statement);
          const bindings = statement.importClause?.namedBindings;
          if (!target || !bindings) return false;
          if (ts.isNamespaceImport(bindings))
            return same(exported(target, declared.name), declared);
          return bindings.elements.some(
            (element) =>
              same(
                exported(
                  target,
                  element.propertyName?.text ?? element.name.text,
                ),
                declared,
              ) && identifiers.get(path)?.has(element.name.text),
          );
        }),
    );
  };

  return {
    declarationsOf: (path: string) => {
      const source = sources.get(path);
      return source ? declarationsOf(source) : [];
    },
    isUsed,
    origins: (path: string, statement: ts.Node) =>
      [...identifiersIn(statement)].flatMap((name) => {
        const found = origin(path, name);
        return found ? [found] : [];
      }),
    sourceOf: (path: string) => sources.get(path),
  };
}

function importBindings(declaration: ts.ImportDeclaration) {
  const clause = declaration.importClause;
  const named = clause?.namedBindings;
  return [
    ...(clause?.name
      ? [{ isNamed: false, name: clause.name.text, text: clause.name.text }]
      : []),
    ...(named && ts.isNamespaceImport(named)
      ? [
          {
            isNamed: false,
            name: named.name.text,
            text: `* as ${named.name.text}`,
          },
        ]
      : []),
    ...(named && ts.isNamedImports(named)
      ? named.elements.map((element) => ({
          isNamed: true,
          name: element.name.text,
          text: element.getText(),
        }))
      : []),
  ];
}

type Edit = { end: number; replacement?: string; start: number };

function applyEdits(text: string, edits: Edit[]) {
  return [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce(
      (out, { end, replacement = "", start }) =>
        out.slice(0, start) + replacement + out.slice(end),
      text,
    );
}

function pruneImports(path: string, before: string, after: string) {
  const used = identifiersIn(sourceOf(path, before));
  const source = sourceOf(path, after);
  const stillUsed = identifiersIn(source);
  const removed: string[] = [];
  const edits = source.statements
    .filter(ts.isImportDeclaration)
    .flatMap((declaration): Edit[] => {
      const bindings = importBindings(declaration);
      const gone = bindings.filter(
        (b) => used.has(b.name) && !stillUsed.has(b.name),
      );
      if (!gone.length) return [];
      removed.push(...gone.map((b) => b.name));
      const kept = bindings.filter((b) => !gone.includes(b));
      if (!kept.length)
        return [
          { end: declaration.getEnd(), start: declaration.getFullStart() },
        ];
      const named = kept.filter((b) => b.isNamed).map((b) => b.text);
      const parts = [
        ...kept.filter((b) => !b.isNamed).map((b) => b.text),
        ...(named.length ? [`{ ${named.join(", ")} }`] : []),
      ];
      return [
        {
          end: declaration.getEnd(),
          replacement: `import ${declaration.importClause?.isTypeOnly ? "type " : ""}${parts.join(", ")} from ${declaration.moduleSpecifier.getText(source)};`,
          start: declaration.getStart(source),
        },
      ];
    });
  return { removed, text: applyEdits(after, edits) };
}

function cut(
  path: string,
  statements: ts.Statement[],
  log: string[],
  touched: Set<string>,
) {
  const text = readFileSync(path, "utf8");
  const { removed, text: pruned } = pruneImports(
    path,
    text,
    applyEdits(
      text,
      statements.map((statement) => ({
        end: statement.getEnd(),
        start: statement.getFullStart(),
      })),
    ),
  );
  for (const name of removed)
    log.push(`removed import ${name} from ${relative(ROOT, path)}`);
  if (pruned.trim()) {
    writeFileSync(path, pruned);
    touched.add(path);
  } else {
    rmSync(path);
    touched.delete(path);
    log.push(`deleted ${relative(ROOT, path)}`);
  }
}

function deleteOrphanHelpers(
  candidates: Declared[],
  { log, touched }: { log: string[]; touched: Set<string> },
) {
  while (candidates.length) {
    const graph = moduleGraph();
    const checked = new Set<string>();
    const next: Declared[] = [];
    const orphans = new Map<string, ts.Statement[]>();
    for (const candidate of candidates) {
      const key = `${candidate.module}#${candidate.name}`;
      if (checked.has(key) || !candidate.module.startsWith(SUPPORT)) continue;
      checked.add(key);
      const own = graph
        .declarationsOf(candidate.module)
        .filter(({ name }) => name === candidate.name)
        .map(({ statement }) => statement);
      if (!own.length || graph.isUsed(candidate, own)) continue;
      for (const statement of own) {
        log.push(
          `deleted helper ${relative(ROOT, candidate.module)}:${lineOf(statement.getSourceFile(), statement)} ${candidate.name}`,
        );
        next.push(
          ...graph
            .origins(candidate.module, statement)
            .filter(({ module, name }) => `${module}#${name}` !== key),
        );
      }
      orphans.set(candidate.module, [
        ...(orphans.get(candidate.module) ?? []),
        ...own,
      ]);
    }
    for (const [path, statements] of orphans)
      cut(path, statements, log, touched);
    candidates = next;
  }
}

function withoutScenarios(
  path: string,
  { examples, scenarios }: { examples: number[]; scenarios: number[] },
) {
  const { document, source } = parseFeature(path);
  const lines = source.split("\n");
  const isComment = (line: number) => /^\s*#/.test(lines[line - 1] ?? "");
  const children = document.feature.children.flatMap((child) =>
    child.scenario ? [child.scenario] : [],
  );
  const blocks = children.map((scenario) => {
    let start = Math.min(
      scenario.location.line,
      ...scenario.tags.map((tag) => tag.location.line),
    );
    while (start > 1 && isComment(start - 1)) start--;
    return { line: scenario.location.line, start };
  });
  const removed = new Set<number>();
  blocks.forEach(({ line, start }, i) => {
    if (!scenarios.includes(line)) return;
    let end = blocks[i + 1]?.start ?? lines.length + 1;
    let from = start;
    if (!blocks[i + 1]) {
      while (from > 1 && !lines[from - 2].trim()) from--;
      end = lines.length + (source.endsWith("\n") ? 0 : 1);
    }
    for (let n = from; n < end; n++) removed.add(n);
  });
  for (const block of children.flatMap((scenario) => scenario.examples)) {
    if (!examples.includes(block.location.line)) continue;
    let from = Math.min(
      block.location.line,
      ...block.tags.map((tag) => tag.location.line),
    );
    while (from > 1 && (isComment(from - 1) || !lines[from - 2].trim())) from--;
    const end = block.tableBody.at(-1)?.location.line ?? block.location.line;
    for (let n = from; n <= end; n++) removed.add(n);
  }
  return lines.filter((_, i) => !removed.has(i + 1)).join("\n");
}

function deleteCypress(
  featurePath: string,
  rewrite?: { examples: number[]; scenarios: number[] },
) {
  const deleted = parseFeature(featurePath);
  const log: string[] = [];
  const touched = new Set<string>();
  if (rewrite) {
    writeFileSync(featurePath, withoutScenarios(featurePath, rewrite));
    log.push(
      `removed ${rewrite.scenarios.length} ported, dropped or skipped scenarios and ${rewrite.examples.length} skipped examples from ${relative(ROOT, featurePath)}`,
    );
  } else {
    rmSync(featurePath);
    log.push(`deleted ${relative(ROOT, featurePath)}`);
  }
  const remaining = filesUnder(INTEGRATION, ".feature").map(parseFeature);
  const remainingTexts = remaining.flatMap((f) => f.stepTexts);

  const graph = moduleGraph();
  const helperCandidates: Declared[] = [];
  for (const path of filesUnder(SUPPORT, ".ts")) {
    const source = sourceOf(path, readFileSync(path, "utf8"));
    const orphans = stepDefinitions(source).filter(
      ({ expression }) =>
        deleted.stepTexts.some((s) => expression.match(s)) &&
        !remainingTexts.some((s) => expression.match(s)),
    );
    if (!orphans.length) continue;
    for (const { expression, statement } of orphans) {
      log.push(
        `deleted step ${relative(ROOT, path)}:${lineOf(source, statement)} ${expression.source ?? expression.regexp}`,
      );
      helperCandidates.push(...graph.origins(path, statement));
    }
    cut(
      path,
      orphans.map(({ statement }) => statement),
      log,
      touched,
    );
  }
  deleteOrphanHelpers(helperCandidates, { log, touched });

  const candidates = new Set(
    deleted.stepTexts.flatMap((s) =>
      [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]),
    ),
  );
  const remainingQuoted = new Set(
    remaining.flatMap((f) =>
      f.stepTexts.flatMap((s) =>
        [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]),
      ),
    ),
  );
  const inRemainingTable = (key: string) =>
    remaining.some((f) =>
      new RegExp(
        `\\|\\s*${key.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\s*\\|`,
      ).test(f.source),
    );
  const supportSources = filesUnder(SUPPORT, ".ts").map((f) =>
    readFileSync(f, "utf8"),
  );
  const fixtureFiles = [
    ...readdirSync(FIXTURES)
      .filter((f) => f.endsWith(".json"))
      .map((f) => join(FIXTURES, f)),
    ...["docker", "integ01"].flatMap((env) =>
      filesUnder(join(FIXTURES, env), ".json"),
    ),
  ];
  for (const path of fixtureFiles) {
    const at = relative(ROOT, path);
    const data: unknown = JSON.parse(readFileSync(path, "utf8"));
    let changed = false;
    const keep = (key: string) => {
      if (
        !candidates.has(key) ||
        remainingQuoted.has(key) ||
        inRemainingTable(key)
      )
        return true;
      if (
        supportSources.some((s) =>
          [`"${key}"`, `'${key}'`, `\`${key}\``].some((q) => s.includes(q)),
        )
      ) {
        log.push(
          `kept fixture key "${key}" in ${at}: read under cypress/support`,
        );
        return true;
      }
      log.push(`deleted fixture key "${key}" from ${at}`);
      changed = true;
      return false;
    };
    const next = Array.isArray(data)
      ? data.flatMap((entry) => {
          if (typeof entry?.description === "string")
            return keep(entry.description) ? [entry] : [];
          if (!Array.isArray(entry?.descriptions)) return [entry];
          const descriptions = entry.descriptions.filter(keep);
          return descriptions.length ? [{ ...entry, descriptions }] : [];
        })
      : data && typeof data === "object"
        ? Object.fromEntries(Object.entries(data).filter(([key]) => keep(key)))
        : data;
    if (!changed) continue;
    writeFileSync(path, JSON.stringify(next, null, 2));
    touched.add(path);
  }
  return { log, touched };
}

async function main(args: string[]) {
  if (args[0] === "--check") {
    const summary: string[] = [];
    for (const path of filesUnder(join(INTEGRATION, "usager"), ".feature")) {
      const {
        ambiguous,
        blockers,
        dropped,
        kept,
        skipped,
        tests,
        unmapped,
        warnings,
      } = port(path, RELEASE_TAG);
      for (const line of unmapped) console.log(line);
      for (const line of ambiguous) console.log(line);
      for (const line of blockers) console.log(`${line} (blocks the port)`);
      for (const line of kept) console.log(`kept ${line}`);
      for (const line of dropped) console.log(`dropped ${line}`);
      for (const line of warnings) console.log(`warning ${line}`);
      const name = relative(INTEGRATION, path);
      summary.push(
        `${name}: ${
          KEPT_FEATURES[name]
            ? `kept whole (${kept.length} scenarios): ${KEPT_FEATURES[name]}`
            : unmapped.length || ambiguous.length || blockers.length
              ? `blocked (${unmapped.length} unmapped, ${ambiguous.length} ambiguous, ${blockers.length} blocking)`
              : `ready (${tests} tests, ${kept.length} kept scenarios, ${dropped.length} dropped scenarios, ${skipped.length} skipped scenarios or examples, ${warnings.length} warnings)`
        }`,
      );
    }
    console.log(["", ...summary].join("\n"));
    return 0;
  }

  const target = /^usager\/([^/]+)$/.exec(args[0] ?? "");
  if (!target || args.some((arg, i) => i > 0 && arg !== "--keep-cypress")) {
    console.error(
      "usage: node scripts/quality-codemod/index.ts usager/<feature> [--keep-cypress] | --check",
    );
    return 2;
  }
  const featurePath = join(INTEGRATION, `${target[0]}.feature`);
  if (!existsSync(featurePath)) {
    console.error(`${relative(ROOT, featurePath)} not found: nothing to port`);
    return 1;
  }
  const name = relative(INTEGRATION, featurePath);
  if (KEPT_FEATURES[name]) {
    console.error(`${name} stays in cypress: ${KEPT_FEATURES[name]}`);
    return 1;
  }
  const {
    ambiguous,
    blockers,
    dropped,
    files,
    kept,
    ported,
    skipped,
    skippedExamples,
    tests,
    unmapped,
    warnings,
  } = port(featurePath, sourceRef(featurePath));
  if (unmapped.length || ambiguous.length || blockers.length) {
    for (const line of unmapped) console.error(`unmapped ${line}`);
    for (const line of ambiguous) console.error(line);
    for (const line of blockers) console.error(`blocked ${line}`);
    return 1;
  }
  if (!files.size) {
    console.error(`${name}: no scenario left to port`);
    return 1;
  }
  const outDir = join(
    OUT,
    "usager",
    target[1].normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
  );
  const specs = await Promise.all(
    [...files].map(async ([file, spec]) => {
      const path = join(outDir, `${file}.e2e.spec.ts`);
      return { path, text: await prettier(path, specSource(spec)) };
    }),
  );
  mkdirSync(outDir, { recursive: true });
  for (const { path, text } of specs) {
    writeFileSync(path, text);
    console.log(`wrote ${relative(ROOT, path)}`);
  }
  const written = new Set(specs.map(({ path }) => basename(path)));
  for (const file of readdirSync(outDir))
    if (!written.has(file))
      console.log(
        `not written by this run ${relative(ROOT, join(outDir, file))}`,
      );
  console.log(`${tests} tests`);
  for (const line of kept) console.log(`kept ${line}`);
  for (const line of dropped) console.log(`dropped ${line}`);
  for (const line of warnings) console.log(`warning ${line}`);
  if (args.includes("--keep-cypress")) {
    for (const line of skipped) console.log(`skipped ${line}`);
    return 0;
  }
  const { log, touched } = deleteCypress(
    featurePath,
    kept.length ? { examples: skippedExamples, scenarios: ported } : undefined,
  );
  for (const path of touched)
    writeFileSync(path, await prettier(path, readFileSync(path, "utf8")));
  for (const line of skipped) console.log(`deleted skipped ${line}`);
  for (const line of log) console.log(line);
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
