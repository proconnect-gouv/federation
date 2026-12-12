import type { StepEntry, Test } from "../index.ts";
import { assertsCurrentPage } from "./pages.ts";

const UNKNOWN_SESSION_COOKIE =
  "s%3Aaaaaaa559244e12db08e445edfb6fc39e20055a03f3e3618d3f18d907055276a94d2146dc999ab8c07bd45120f93fa03c8c2e30cb4497a349f299bb4384d7449.x5K8E3fK00eFl1yRIlvArTJQd373CHg7yQ7h1ZEsoKw";

function cookie(t: Test, name: string) {
  assertsCurrentPage(t);
  return `${t.import("#testing", "cookieValue")}(${t.browserAgent}, ${JSON.stringify(name)})`;
}

export const steps: StepEntry[] = [
  {
    expression: /^le cookie "([^"]+)" est (présent|absent|supprimé)$/,
    code: (t, name, state) =>
      state === "présent"
        ? `assert.ok(${cookie(t, t.literal(name))});`
        : `assert.equal(${cookie(t, t.literal(name))}, undefined);`,
  },
  {
    expression: /^je mémorise la valeur du cookie "([^"]+)"$/,
    code: (t, name) => {
      const variable = t.fresh("cookie");
      t.memory[`cookie ${name}`] = variable;
      return `const ${variable} = ${cookie(t, t.literal(name))};`;
    },
  },
  {
    expression: /^la valeur du cookie "([^"]+)" est (identique|différente)$/,
    code: (t, name, comparison) => {
      const memorized = t.memory[`cookie ${name}`];
      if (!memorized) throw new Error(`no cookie "${name}" is memorized`);
      return `assert.${comparison === "identique" ? "equal" : "notEqual"}(${cookie(t, name)}, ${memorized});`;
    },
  },
  {
    expression:
      "je force un sessionId inexistant dans le cookie de session AgentConnect",
    code: (t) =>
      `${t.browserAgent}.jar.setCookie("pc_session_id=${UNKNOWN_SESSION_COOKIE}", "127.0.0.1", "/");`,
  },
  {
    expression: "je supprime les cookies AgentConnect",
    code: (t) => `${t.import("#testing", "clearCookies")}(${t.browserAgent});`,
  },
  {
    expression: "je supprime les cookies du fournisseur d'identité {string}",
    code: () => [],
  },
];
