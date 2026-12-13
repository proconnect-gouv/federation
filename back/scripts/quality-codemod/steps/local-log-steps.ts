import type { StepEntry, Test } from "../index.ts";
import { assertsCurrentPage } from "./pages.ts";

const LITERAL_VALUES = ["false", "null", "true"];

function event(t: Test, name: string) {
  assertsCurrentPage(t);
  return `bench.lastEvent(${JSON.stringify(name)})`;
}

export const steps: StepEntry[] = [
  {
    expression:
      /^l'événement "([^"]+)" (est|n'est pas) journalisé(?: avec )?((?:"[^"]+" "(?:[^"]*)"(?: et )?)+)?$/,
    code: (t, name, logged, info) => {
      const userinfo: string[] = [];
      if (t.literal(name) === "SP_REQUESTED_FC_USERINFO") {
        const journey = t.connected();
        const lines = t.userinfo(journey);
        if (lines.length)
          userinfo.push(
            ...lines,
            `assert.equal(${journey.vars.userinfo}.status, 200);`,
          );
      }
      if (logged !== "est")
        return `assert.equal(${event(t, t.literal(name))}, undefined);`;
      const pairs =
        info === "null"
          ? []
          : info.split(" et ").flatMap((part) => {
              const pair = /^"([^"]+)" "([^"]*)"$/.exec(part);
              return pair ? [[pair[1], pair[2]]] : [];
            });
      if (!pairs.length)
        return [...userinfo, `assert.ok(${event(t, t.literal(name))});`];
      const variable = t.fresh("event");
      return [
        ...userinfo,
        `const ${variable} = ${event(t, t.literal(name))};`,
        `assert.ok(${variable});`,
        ...pairs.map(([key, value]) =>
          value === "non null"
            ? `assert.match(${t.member(variable, key)} as string, /^.+$/);`
            : `assert.equal(${t.member(variable, key)}, ${LITERAL_VALUES.includes(value) ? value : JSON.stringify(value)});`,
        ),
      ];
    },
  },
  {
    expression: /^je mémorise la valeur "([^"]+)" de l'événement "([^"]+)"$/,
    code: (t, key, name) => {
      const variable = t.fresh(key.replace(/\W/g, ""));
      t.memory[`event ${key}`] = variable;
      return `const ${variable} = ${event(t, t.literal(name))}?.${key};`;
    },
  },
  {
    expression:
      /^la valeur "([^"]+)" est (identique|différente) dans l'événement "([^"]+)"$/,
    code: (t, key, comparison, name) => {
      const memorized = t.memory[`event ${key}`];
      if (!memorized) throw new Error(`no event value "${key}" is memorized`);
      return `assert.${comparison === "identique" ? "equal" : "notEqual"}(${event(t, t.literal(name))}?.${key}, ${memorized});`;
    },
  },
];
