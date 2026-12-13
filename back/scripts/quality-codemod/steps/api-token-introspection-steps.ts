import { serviceProviderOf } from "../fixtures.ts";
import type { StepEntry, Test } from "../index.ts";

const VALID_TOKEN_INTROSPECTION_KEYS = [
  "active",
  "client_id",
  "exp",
  "iat",
  "iss",
  "scope",
  "sub",
  "token_type",
];

function introspection(t: Test) {
  const tokenIntrospection = t.memory.tokenIntrospection;
  if (!tokenIntrospection) throw new Error("no access token is introspected");
  t.assertsRoute("POST /api/v2/token/introspection");
  return tokenIntrospection;
}

export const steps: StepEntry[] = [
  {
    expression: "le checktoken endpoint envoie un token d'introspection valide",
    code: (t) => {
      const tokenIntrospection = introspection(t);
      return [
        `assert.equal(${tokenIntrospection}.active, true);`,
        `assert.deepEqual(Object.keys(${tokenIntrospection}).sort(), ${t.js(VALID_TOKEN_INTROSPECTION_KEYS)});`,
        `assert.equal(typeof ${tokenIntrospection}.iss, "string");`,
        `assert.notEqual(${tokenIntrospection}.iss, "");`,
        `assert.equal(typeof ${tokenIntrospection}.token_type, "string");`,
        `assert.notEqual(${tokenIntrospection}.token_type, "");`,
      ];
    },
  },
  {
    expression: "le checktoken endpoint envoie un token d'introspection expiré",
    code: (t) => `assert.deepEqual(${introspection(t)}, { active: false });`,
  },
  {
    expression:
      "le token d'introspection a une propriété {string} égale à {string}",
    code: (t, property, value) =>
      `assert.equal(${t.member(introspection(t), t.literal(property))}, ${t.value(value).src});`,
  },
  {
    expression:
      'le token d\'introspection a une propriété "sub" égale au sub mémorisé',
    code: (t) => {
      if (!t.memory.sub) throw new Error("no sub is memorized");
      return `assert.equal(${introspection(t)}.sub, ${t.memory.sub});`;
    },
  },
  {
    expression:
      /le token d'introspection a une propriété "client_id" avec le client_id du fournisseur de service "([^"]+)"/,
    code: (t, description) => {
      const { isDefault, key } = serviceProviderOf(t.literal(description));
      const clientId = isDefault
        ? `${t.import("#testing", "MOCK_SP_QUERY")}.client_id`
        : `${t.member(t.import("#seed/service-providers", "serviceProviders"), key)}.key`;
      return `assert.equal(${introspection(t)}.client_id, ${clientId});`;
    },
  },
  {
    expression:
      "le token d'introspection a une propriété \"iat\" avec le timestamp de création de l'access token",
    code: (t) => {
      const iat = `${introspection(t)}.iat`;
      return `assert.ok(typeof ${iat} === "number" && ${iat} <= Math.round(Date.now() / 1000));`;
    },
  },
  {
    expression:
      "le token d'introspection a une propriété \"exp\" avec le timestamp d'expiration de l'access token",
    code: (t) => {
      const exp = `${introspection(t)}.exp`;
      return `assert.ok(typeof ${exp} === "number" && ${exp} > Math.round(Date.now() / 1000));`;
    },
  },
];
