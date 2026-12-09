// Writes the cypress api features as node:test specs, one file per route:
//   cd back && node scripts/quality-codemod/index.ts
// Reads quality/cypress/integration/api/*.feature and the api-common.json fixture
// (needs `npm ci` in quality/), writes test/integration/api/<feature>/<route>.e2e.spec.ts
// and api-common-requests.ts. Each cypress step becomes its comment, then the code
// `steps` maps it to. Scenarios tagged @ignoreDocker or @hybridge stay in cypress.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { format, resolveConfig } from "prettier";

const BACK = resolve(import.meta.dirname, "../..");
const QUALITY = resolve(BACK, "../quality");
const FEATURES = join(QUALITY, "cypress/integration/api");
const OUT = join(BACK, "test/integration/api");
const SOURCE_URL =
  "https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api";
const CORE_URL = "https://core-fca-low.docker.dev-franceconnect.fr";

const fromPreprocessor = createRequire(
  createRequire(join(QUALITY, "package.json")).resolve(
    "@badeball/cypress-cucumber-preprocessor",
  ),
);
const { AstBuilder, GherkinClassicTokenMatcher, Parser } =
  fromPreprocessor("@cucumber/gherkin");
const { IdGenerator } = fromPreprocessor("@cucumber/messages");

const fixtures: Record<string, Fixture> = JSON.parse(
  readFileSync(
    join(QUALITY, "cypress/fixtures/fca-low/docker/api-common.json"),
    "utf8",
  ),
);
const discoveryDto = readFileSync(
  join(QUALITY, "cypress/support/api/dto/get-discovery.dto.ts"),
  "utf8",
);
const sharedRequests = new Set<string>();

// prettier-ignore
const steps: Record<string, (t: Test, args: string[]) => Emitted> = {
  // requests
  "je prépare une requête {string}": (t, [key]) => prepare(t, key),
  "je retire le paramètre {string} de la requête": (_, [name]) => set(name, "undefined"),
  "je retire {string} du corps de la requête": (_, [name]) => set(name, "undefined"),
  "je mets {string} dans le paramètre {string} de la requête": (_, [value, name]) => set(name, fromRow(value)),
  "je mets {string} dans la propriété {string} du corps de la requête": (_, [value, name]) => set(name, fromRow(value)),
  "je mets la donnée mémorisée {string} dans la propriété {string} du corps de la requête": (_, [key, name]) => set(name, camel(key)),
  'je mets le state fourni par AC dans le paramètre "state" de la requête': () => set("state", "identityProvider.state"),
  'je mets le code renvoyé par PC au FS dans la propriété "code" du corps de la requête': () => set("code", "signedIn.code"),
  "je configure la requête pour ne pas suivre les redirections": (t) => { t.follow = false; return []; },
  "je lance la requête": (t) => send(t),
  "je mémorise la propriété {string} du corps de la réponse": (t, [name]) => [`const ${camel(name)} = ${member(`${t.res}.body`, name)};`, ok(camel(name))],

  // browser journey
  "je navigue sur la page fournisseur de service": (t) => { t.client = "serviceProvider"; return { open: { base: "MOCK_SP_QUERY", declare: (query) => `const serviceProvider = bench.visitServiceProvider(${query});` } }; },
  'je paramètre un intercepteur pour l\'appel à la redirect_uri du fournisseur de service "par défaut"': () => [],
  'je paramètre un intercepteur pour l\'appel authorize au fournisseur d\'identité "par défaut"': () => [],
  "le fournisseur de service demande un niveau de sécurité {string} via acr_values": (_, [acr]) => set("acr_values", literal(acr)),
  "je clique sur le bouton ProConnect": (t) => clickProConnect(t, ""),
  "je clique sur le bouton ProConnect PKCE": (t) => clickProConnect(t, pkceQuery()),
  "j'entre l'email {string}": (t, [email]) => { t.email = email; return []; },
  "je clique sur le bouton de connexion": (t) => `${t.readsLater(/authentifie|state fourni par AC/, "identityProvider")}await interaction.continueWithEmail(${literal(t.email)});`,
  "le fournisseur d'identité renvoie l'erreur {string} avec {string}": (t, [error, description]) => { t.idpError = true; return `const idpError = { error: ${literal(error)}, error_description: ${literal(description)} };`; },
  "je m'authentifie": (t) => authenticate(t),

  // response
  "le statut de la réponse est {int}": (t, [status]) => equal(`${t.res}.status`, number(status)),
  'l\'entête de la réponse a une propriété "content-type" contenant {string}': (t, [type]) => equal(`${t.res}.type`, fromRow(type)),
  "l'entête de la réponse a une propriété {string} égale à {string}": (t, [name, value]) => equal(`${t.res}.headers[${literal(name)}]`, fromRow(value)),
  "l'entête de la réponse n'a pas de propriété {string}": (t, [name]) => equal(`${t.res}.headers[${literal(name)}]`, "undefined"),
  'l\'entête de la réponse a une propriété "location" contenant l\'url de callback du FS avec une erreur': (t) => callbackUrl(t, "?"),
  'l\'entête de la réponse a une propriété "location" contenant l\'url de callback du FS avec l\'erreur': (t) => callbackUrl(t, "?"),
  'l\'entête de la réponse a une propriété "location" contenant l\'url de callback du FS avec l\'erreur (fragment)': (t) => callbackUrl(t, "#"),
  "l'url de callback du FS a un paramètre {string} égal à {string}": (t, [name, value]) => equal(`callbackParams(${t.res}.headers.location).get(${literal(name)})`, fromRow(value)),
  "le corps de la réponse a {int} propriétés": (t, [count]) => equal(`Object.keys(${t.res}.body).length`, number(count)),
  "le corps de la réponse a une propriété {string}": (t, [name]) => ok(`${literal(name)} in ${t.res}.body`),
  "le corps de la réponse a une propriété {string} égale à {string}": (t, [name, value]) => equal(member(`${t.res}.body`, name), fromRow(value)),
  "le corps de la réponse a une propriété {string} égale à {int}": (t, [name, value]) => equal(member(`${t.res}.body`, name), number(value)),
  "le corps de la réponse contient une erreur avec les champs error et error_description": (t) => [ok(`"error" in ${t.res}.body`), ok(`"error_description" in ${t.res}.body`)],
  "le corps de la réponse est {string}": (t, [text]) => equal(`${t.res}.text`, fromRow(text)),
  "le corps de la réponse contient une page web": (t) => ok(`${t.res}.text.includes("<html")`),
  "le corps de la réponse contient {string}": (t, [text]) => ok(`${t.res}.text.includes(${fromRow(text)})`),
  "le corps de la réponse contient une configuration openid": (t) => `assert.deepEqual(${typesOf(`${t.res}.body`)}, { ${discoveryTypes()} });`,
  "{string} contient uniquement {string} dans la configuration openid": (t, [name, values]) => `assert.deepEqual(${member(`${t.res}.body`, name)}, ${literal(values.split(" "))});`,
  "{string} contient {string} dans la configuration openid": (t, [name, values]) => found(t, name, values, "!"),
  "{string} ne contient pas {string} dans la configuration openid": (t, [name, values]) => found(t, name, values, ""),

  // JWT
  "le corps de la réponse contient le JWT id_token pour le FS": (t) => decodeJwt(t, `${t.res}.body.id_token`, 450),
  "le corps de la réponse contient un JWT d'introspection": (t) => decodeJwt(t, `${t.res}.text`, 50),
  "le JWT n'est pas chiffré": (t) => equal(`${t.jwt}.split(".").length`, "3"),
  "l'entête du JWS a une propriété {string} égale à {string}": (_, [name, value]) => equal(member("header", name), fromRow(value)),
  "le payload du JWT a {int} propriétés": (_, [count]) => equal(`Object.keys(payload).length`, number(count)),
  "le payload du JWT a une propriété {string}": (_, [name]) => ok(`${literal(name)} in payload`),
  "le payload du JWT a une propriété {string} égale à {string}": (_, [name, value]) => equal(member("payload", name), fromRow(value)),

  // pages
  "je suis redirigé vers la page erreur technique": (t) => ok(`${t.res}.text.includes('data-testid="error-section"')`),
  "je suis redirigé vers la page interaction": (t) => ok(`${t.res}.text.includes('data-testid="interaction-connection-button"')`),
  "le code d'erreur est {string}": (t, [code]) => equal(`errorPageCode(${t.res}.text)`, fromRow(code)),
  "le message d'erreur est {string}": (t, [message]) => equal(`errorPageMessage(${t.res}.text)`, fromRow(message)),
  "le lien retour vers le FS n'est pas affiché dans la page erreur technique": (t) => ok(`!${t.res}.text.includes('data-testid="back-to-sp-link"')`),
};

function prepare(t: Test, key: string): Emitted {
  t.requestKey = key;
  const { body, qs } = fixtures[key];
  const rest = t.steps.slice(t.index + 1);
  const edited = rest
    .slice(
      0,
      rest.findIndex(({ text }) => text === "je lance la requête"),
    )
    .some(({ text }) => /^je (mets|retire) /.test(text));
  if (!(qs ?? body) || (sharedRequests.has(key) && !edited && !t.overrides)) {
    t.request = requestConstant(key);
    return { open: undefined };
  }
  t.request = `${camel(key)}${qs ? "Query" : "Body"}`;
  const base = sharedRequests.has(key) ? requestConstant(key) : (qs ?? body);
  return {
    open: {
      base,
      declare: (value) => `const ${t.request} = ${value};`,
      spread: t.overrides && `row.${t.overrides}`,
    },
  };
}

function send(t: Test) {
  const { body, form, headers, method, qs, url } = fixtures[t.requestKey];
  const path = url.replace(CORE_URL, "");
  if (method === "GET" && t.follow)
    return respond(t, method, path, follow(t, path, qs && t.request));
  const raw = `${t.client}.agent`;
  const call = [
    `${raw}.${method.toLowerCase()}(${literal(path)})`,
    form ? `.type("form")` : "",
    headers ? `.set(${literal(headers)})` : "",
    qs ? `.query(${t.request})` : "",
    body ? `.send(${t.request})` : "",
  ];
  return respond(t, method, path, call.join(""));
}

function follow(t: Test, path: string, query?: string) {
  return `${t.client}.get(${[literal(path), query].filter(Boolean).join(", ")})`;
}

function respond(t: Test, method: string, path: string, call: string) {
  const sends = t.steps.filter(
    ({ text }) => text === "je lance la requête",
  ).length;
  const declared = t.responses++ > 0;
  const declaration = sends > 1 ? "let response" : "const response";
  t.res = "response";
  t.route = `${method} ${path}`;
  return `${declared ? "response" : declaration} = await ${call};`;
}

function clickProConnect(t: Test, extraQuery: string) {
  t.res = "interaction.response";
  return `const interaction = await serviceProvider.clickProConnect(${extraQuery});`;
}

function pkceQuery() {
  const verifier = literal(fixtures["token-pkce"].body.code_verifier);
  return `{ code_challenge: createHash("sha256").update(${verifier}).digest("base64url"), code_challenge_method: "S256" }`;
}

function authenticate(t: Test) {
  if (t.idpError) {
    const query = "{ ...idpError, state: identityProvider.state }";
    return respond(
      t,
      "GET",
      "/api/v2/oidc-callback",
      follow(t, "/api/v2/oidc-callback", query),
    );
  }
  const acrStep = /^le payload du JWT a une propriété "acr" égale à "(.+)"$/;
  const acr = t.steps.map(({ text }) => acrStep.exec(text)?.[1]).find(Boolean);
  const amr = t.steps.some(
    ({ text }) => text === 'le payload du JWT a une propriété "amr"',
  );
  const answer = [
    acr && `acr: ${literal(acr)}`,
    amr && `amr: ${literal(["pwd"])}`,
  ].filter(Boolean);
  const argument = answer.length ? `{ ${answer.join(", ")} }` : "";
  return `${t.readsLater(/code renvoyé par PC/, "signedIn")}await identityProvider.authenticate(${argument});`;
}

function callbackUrl(t: Test, delimiter: string) {
  const masked = `${fixtures.authorize.qs.redirect_uri}${delimiter}error=*&error_description=*&state=*&iss=*`;
  const actual = `${t.res}.headers.location.replace(/=[^&]+/g, "=*")`;
  return equal(actual, literal(masked));
}

function found(t: Test, name: string, values: string, not: string) {
  return `assert.deepEqual(${literal(values.split(" "))}.filter((value) => ${not}${member(`${t.res}.body`, name)}.includes(value)), []);`;
}

function typesOf(value: string) {
  return `Object.fromEntries(Object.entries(${value}).map(([key, value]) => [key, Array.isArray(value) && value.every((item) => typeof item === "string") ? "string[]" : value === "" ? "empty string" : typeof value]))`;
}

function discoveryTypes() {
  const properties = discoveryDto.matchAll(
    /((?:@\w+\([^)]*\)\s+)+)readonly (\w+):/g,
  );
  return [...properties]
    .map(([, decorators, name]) => {
      const type = decorators.includes("@IsArray")
        ? "string[]"
        : decorators.includes("@IsBoolean")
          ? "boolean"
          : "string";
      return `${name}: ${literal(type)}`;
    })
    .join(", ");
}

function decodeJwt(t: Test, token: string, minLength: number) {
  t.jwt = token;
  return [
    ok(`${token}.length > ${minLength}`),
    `const [header, payload] = ${token}.split(".").slice(0, 2).map((part) => JSON.parse(Buffer.from(part, "base64url").toString()));`,
  ];
}

const literal = (value: unknown) => JSON.stringify(value);
const member = (object: string, name: string) => {
  if (!/^[A-Za-z_$][\w$]*$/.test(name))
    throw new Error(`not a property name: ${name}`);
  return `${object}.${name}`;
};
const equal = (actual: string, expected: string) =>
  `assert.equal(${actual}, ${expected});`;
const ok = (value: string) => `assert.ok(${value});`;
const set = (name: string, value: string): Emitted => ({ set: [name, value] });
const camel = (text: string) =>
  text.replace(/[-_](\w)/g, (_, letter: string) => letter.toUpperCase());
const requestConstant = (key: string) => `${camel(key)}Request`;
const fromRow = (text: string) => {
  const whole = /^<(\w+)>$/.exec(text);
  if (whole) return `row.${whole[1]}`;
  if (!/<\w+>/.test(text)) return literal(text);
  return `\`${text.replace(/[`\\$]/g, "\\$&").replace(/<(\w+)>/g, "${row.$1}")}\``;
};
const number = (text: string) => (/^\d+$/.test(text) ? text : fromRow(text));
const isEdit = (text: string) => /^je (mets|retire) /.test(text);
const stepPatterns = Object.entries(steps).map(([expression, emit]) => {
  const pattern = expression
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\\\{string\\\}/g, '"([^"]*)"')
    .replace(/\\\{int\\\}/g, "(\\d+|<\\w+>)");
  return [new RegExp(`^${pattern}$`, "d"), emit, expression] as const;
});
const columnNames: Record<string, string> = {
  "le code d'erreur est {string}": "code",
  "le message d'erreur est {string}": "message",
  "le statut de la réponse est {int}": "status",
};

function renderTest(title: string, t: Test) {
  const lines: string[] = [];
  let open:
    | ({ comment: string; entries: string[]; keys: string[] } & PendingRequest)
    | undefined;
  const close = () => {
    if (!open) return;
    const { base, comment, declare, entries, keys, spread } = open;
    open = undefined;
    const trailing = entries.splice(
      entries.findLastIndex((entry) => !entry.startsWith("//")) + 1,
    );
    if (spread) {
      entries.push(`...${spread},`);
      keys.push(spread);
    }
    const kept =
      typeof base === "string"
        ? [`...${base},`]
        : Object.entries(base)
            .filter(([key]) => !keys.includes(key))
            .map(([key, value]) => `${key}: ${literal(value)},`);
    const value =
      typeof base === "string" && keys.length === 0
        ? base
        : `{\n${[...kept, ...entries].join("\n")}\n}`;
    lines.push(comment, declare(value), ...trailing);
  };
  t.steps.forEach(({ keyword, location, text }, index) => {
    const matches = stepPatterns.filter(([pattern]) => pattern.test(text));
    if (matches.length !== 1)
      throw new Error(`${matches.length} steps match line ${location.line}`);
    const [[pattern, emit]] = matches;
    const comment = `// ${keyword.trim()} ${text}`;
    t.index = index;
    const emitted = emit(t, pattern.exec(text).slice(1));
    if (typeof emitted !== "string" && "open" in emitted) {
      close();
      if (emitted.open)
        open = { ...emitted.open, comment, entries: [], keys: [] };
      else lines.push(comment);
    } else if (typeof emitted !== "string" && "set" in emitted) {
      open.entries.push(comment, `${emitted.set[0]}: ${emitted.set[1]},`);
      open.keys.push(emitted.set[0]);
    } else if (emitted.length === 0 && open) {
      open.entries.push(comment);
    } else {
      close();
      lines.push(comment, ...[emitted].flat());
    }
  });
  close();
  const seeded = t.steps.some(
    ({ text }) =>
      text.startsWith("je navigue sur la page") ||
      /client_id/.test(
        literal(fixtures[/^je prépare une requête "(.+)"$/.exec(text)?.[1]]),
      ),
  );
  return [
    `it(${title}, async () => {`,
    `await using bench = await TestingBench.create()${seeded ? ".withDevelopmentSeed()" : ""}.start();`,
    ...lines,
    `});`,
  ];
}

function migratedFrom(file: string, scenario: Scenario, last: number) {
  return `// Migrated from ${SOURCE_URL}/${file}#L${scenario.location.line}-L${last}`;
}

function renderScenario(scenario: Scenario, file: string) {
  const t = new Test(scenario.steps);
  const migrated = (last: number) => migratedFrom(file, scenario, last);
  if (scenario.examples.length === 0) {
    const test = renderTest(literal(scenario.name), t);
    return {
      code: [migrated(scenario.steps.at(-1).location.line), ...test],
      route: t.route,
    };
  }
  const rows = scenario.examples.flatMap(({ tableBody, tableHeader }) =>
    tableBody.flatMap(({ cells, location }) => {
      const fields = tableHeader.cells.map(
        ({ value: name }, index) => `${name}: ${literal(cells[index].value)}`,
      );
      return [migrated(location.line), `{ ${fields.join(", ")} },`];
    }),
  );
  const firstColumn = scenario.examples[0].tableHeader.cells[0].value;
  const title = /<\w+>/.test(scenario.name)
    ? scenario.name
    : `${scenario.name} (<${firstColumn}>)`;
  const test = renderTest(fromRow(title), t);
  return {
    code: [`for (const row of [`, ...rows, `]) {`, ...test, `}`],
    route: t.route,
  };
}

function renderFeature({ document, file }: Feature) {
  const comments = document.comments.map(({ location, text }) => ({
    line: location.line,
    text: text.trim(),
  }));
  const members = document.feature.children.flatMap(({ scenario }) => {
    const before = comments.filter(({ line }) => line < scenario.location.line);
    const leading = comments
      .splice(0, before.length)
      .map(({ text }) => text.replace(/^#/, "//"));
    const skipped = [...document.feature.tags, ...scenario.tags].some(
      ({ name }) => ["@hybridge", "@ignoreDocker"].includes(name),
    );
    return skipped ? [] : [{ leading, scenario }];
  });
  const routes = new Map<string, string[]>();
  for (const group of groupScenarios(members))
    for (const { code, route } of renderGroup(group, file))
      routes.set(route, [...(routes.get(route) ?? []), code.join("\n")]);
  return [...routes].map(([route, tests]) => {
    const slug = route
      .replace(/^\w+ \/api\/v2\/(\.well-known\/)?/, "")
      .replace(/\//g, "-");
    const source = [
      `import assert from "node:assert/strict";`,
      `import { createHash } from "node:crypto";`,
      `import { describe, it } from "node:test";`,
      `import { ${[...sharedRequests].map(requestConstant).join(", ")} } from "../api-common-requests";`,
      `import { callbackParams, errorPageCode, errorPageMessage, MOCK_SP_QUERY, TestingBench } from "#testing";`,
      ``,
      `describe(${literal(route)}, () => {`,
      tests.join("\n\n"),
      `});`,
    ];
    const folder = file.replace(/^api-/, "").replace(/\.feature$/, "");
    return {
      out: join(OUT, folder, `${slug}.e2e.spec.ts`),
      source: source.join("\n"),
    };
  });
}

function groupScenarios(members: Member[]) {
  const texts = ({ scenario }: Member) =>
    scenario.steps.map(({ text }) => text);
  const exact = (member: Member) => [...texts(member)].sort().join("\n");
  const groups = new Map<string, Member[]>();
  for (const member of members) {
    const duplicated =
      members.filter((other) => exact(other) === exact(member)).length > 1;
    const key =
      member.scenario.examples.length > 0
        ? `outline ${member.scenario.location.line}`
        : duplicated
          ? `same ${exact(member)}`
          : texts(member)
              .filter((text) => !isEdit(text))
              .map((text) =>
                text.replace(/"[^"]*"/g, '""').replace(/\d+/g, "0"),
              )
              .join("\n");
    groups.set(key, [...(groups.get(key) ?? []), member]);
  }
  return [...groups.values()];
}

function renderGroup(group: Member[], file: string) {
  if (group.length > 1) {
    const table = renderTable(group, file);
    if (table) return [table];
  }
  return group.map(({ leading, scenario }) => {
    const { code, route } = renderScenario(scenario, file);
    return { code: [...leading, ...code], route };
  });
}

function renderTable(group: Member[], file: string) {
  const [first] = group;
  const links = group.map(({ leading, scenario }) => [
    ...leading,
    migratedFrom(file, scenario, scenario.steps.at(-1).location.line),
  ]);
  const all = group.map(({ scenario }) => scenario.steps);
  const shared = ({ text }: Step) =>
    all.every((steps) => steps.some((step) => step.text === text));
  if (all.every((steps) => steps.every(shared))) {
    const t = new Test(first.scenario.steps);
    const test = renderTest(literal(first.scenario.name), t);
    return { code: [...links.flat(), ...test], route: t.route };
  }
  const template = all[0]
    .filter((step) => !isEdit(step.text) || shared(step))
    .map((step) => ({ ...step }));
  const plain = all.map((steps) => steps.filter(({ text }) => !isEdit(text)));
  const columns = new Map<string, string[]>();
  for (const [index, step] of template
    .filter(({ text }) => !isEdit(text))
    .entries()) {
    const [pattern, , expression] = stepPatterns.find(([pattern]) =>
      pattern.test(step.text),
    );
    const matches = plain.map((steps) => pattern.exec(steps[index].text));
    for (let arg = matches[0].length - 1; arg > 0; arg--) {
      const values = matches.map((match) => match[arg]);
      if (values.every((value) => value === values[0])) continue;
      const constant = matches[0]
        .slice(1)
        .find(
          (value, other) =>
            other + 1 !== arg &&
            /^[\w-]+$/.test(value) &&
            matches.every((match) => match[other + 1] === value),
        );
      const name = columnNames[expression] ?? (constant && camel(constant));
      if (!name || columns.has(name)) return undefined;
      const [start, end] = matches[0].indices[arg];
      const quoted = step.text[start - 1] === '"';
      columns.set(
        name,
        values.map((value) => (quoted ? literal(value) : value)),
      );
      step.text = `${step.text.slice(0, start)}<${name}>${step.text.slice(end)}`;
    }
  }
  const edits = all.map((steps) =>
    steps.filter((step) => isEdit(step.text) && !shared(step)),
  );
  const prepared = template.filter(({ text }) =>
    text.startsWith("je prépare une requête "),
  );
  const t = new Test(template);
  if (edits.some((steps) => steps.length > 0)) {
    if (prepared.length !== 1) return undefined;
    const { body, qs } = fixtures[/"(.+)"/.exec(prepared[0].text)[1]];
    if (!(qs ?? body)) return undefined;
    t.overrides = qs ? "query" : "body";
  }
  const rows = group.flatMap(({ scenario }, index) => {
    const overrides = edits[index].map(({ text }) => {
      const [pattern, emit] = stepPatterns.find(([pattern]) =>
        pattern.test(text),
      );
      const { set } = emit(new Test([]), pattern.exec(text).slice(1)) as {
        set: [string, string];
      };
      return `${set[0]}: ${set[1]}`;
    });
    const fields = [
      ...[...columns].map(([name, values]) => `${name}: ${values[index]}`),
      ...(t.overrides ? [`${t.overrides}: { ${overrides.join(", ")} }`] : []),
      `scenario: ${literal(scenario.name)}`,
    ].sort();
    return [
      ...links[index],
      ...edits[index].map(
        ({ keyword, text }) => `// ${keyword.trim()} ${text}`,
      ),
      `{ ${fields.join(", ")} },`,
    ];
  });
  const test = renderTest("row.scenario", t);
  return {
    code: [`for (const row of [`, ...rows, `]) {`, ...test, `}`],
    route: t.route,
  };
}

async function write(out: string, source: string) {
  mkdirSync(dirname(out), { recursive: true });
  const options = { ...(await resolveConfig(out)), filepath: out };
  writeFileSync(out, await format(source, options));
  console.log(relative(BACK, out));
}

async function main() {
  const features: Feature[] = readdirSync(FEATURES)
    .filter((file) => file.endsWith(".feature"))
    .sort()
    .map((file) => ({
      document: new Parser(
        new AstBuilder(IdGenerator.incrementing()),
        new GherkinClassicTokenMatcher(),
      ).parse(readFileSync(join(FEATURES, file), "utf8")),
      file,
    }));

  const scenarios = features.flatMap(({ document }) =>
    document.feature.children.map(({ scenario }) => scenario),
  );
  for (const key of Object.keys(fixtures).sort()) {
    const { body, qs } = fixtures[key];
    const users = scenarios.filter(({ steps }) =>
      steps.some(({ text }) => text === `je prépare une requête "${key}"`),
    );
    if ((qs ?? body) && users.length > 1) sharedRequests.add(key);
  }

  const constants = [...sharedRequests].map((key) => {
    const { body, qs } = fixtures[key];
    return `export const ${requestConstant(key)} = ${literal(qs ?? body)};`;
  });
  await write(join(OUT, "api-common-requests.ts"), constants.join("\n\n"));
  for (const feature of features)
    for (const { out, source } of renderFeature(feature))
      await write(out, source);
}

class Test {
  client = "bench";
  email = "";
  follow = true;
  idpError = false;
  index = 0;
  jwt = "";
  overrides = "";
  request = "";
  requestKey = "";
  res = "response";
  responses = 0;
  route = "";
  readonly steps: Step[];

  constructor(steps: Step[]) {
    this.steps = steps;
  }

  readsLater(pattern: RegExp, name: string) {
    const later = this.steps.slice(this.index + 1);
    return later.some(({ text }) => pattern.test(text))
      ? `const ${name} = `
      : "";
  }
}

type Emitted =
  | string
  | string[]
  | { open: PendingRequest | undefined }
  | { set: [string, string] };

interface PendingRequest {
  base: string | Record<string, unknown>;
  declare: (value: string) => string;
  spread?: string;
}

interface Member {
  leading: string[];
  scenario: Scenario;
}

interface Fixture {
  body?: Record<string, string>;
  form?: boolean;
  headers?: Record<string, string>;
  method: string;
  qs?: Record<string, string | string[]>;
  url: string;
}

interface Feature {
  document: {
    comments: { location: { line: number }; text: string }[];
    feature: { children: { scenario: Scenario }[]; tags: { name: string }[] };
  };
  file: string;
}

interface Scenario {
  examples: { tableBody: Row[]; tableHeader?: Row }[];
  location: { line: number };
  name: string;
  steps: Step[];
  tags: { name: string }[];
}

type Row = { cells: { value: string }[]; location: { line: number } };
type Step = { keyword: string; location: { line: number }; text: string };

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
