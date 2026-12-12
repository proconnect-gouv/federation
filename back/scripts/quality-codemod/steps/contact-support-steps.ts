import { defaultAccount } from "../fixtures.ts";
import type { StepEntry } from "../index.ts";
import { pageResponse } from "./pages.ts";

const SUPPORT_EMAIL = "support+federation@proconnect.gouv.fr";

export const steps: StepEntry[] = [
  {
    expression: /^le lien vers le support (est|n'est pas) affiché$/,
    code: (t, shown) => {
      const response = pageResponse(t);
      const supportLink = t.import("#testing", "supportLink");
      const link = t.fresh("link");
      t.memory.supportLink = link;
      return [
        () => `const ${link} = ${supportLink}(${response()}.text);`,
        `assert.${shown === "est" ? "equal" : "notEqual"}(${link}?.to, ${JSON.stringify(SUPPORT_EMAIL)});`,
      ];
    },
  },
  {
    expression:
      /^le lien est celui par défaut avec le fs "([^"]+)", le fi "([^"]+)" et l'erreur "([^"]+)"$/,
    code: (t, spName, idpName, code) => {
      const link = t.memory.supportLink;
      if (!link) throw new Error("no support link is read");
      const report = t.fresh("report");
      return [
        `const ${report} = ${t.import("#testing", "defaultContactReport")}(${link}?.body);`,
        `assert.match(${report}.code, /^${t.literal(code)} \\(\\w+Exception\\)$/);`,
        `assert.equal(${link}?.subject, \`Signaler l’erreur \${${report}.code} sur ProConnect\`);`,
        `assert.equal(${report}.spName, ${t.value(spName).src});`,
        `assert.equal(${report}.idpName, ${t.value(idpName).src});`,
      ];
    },
  },
  {
    expression:
      /^le lien correspond à l'erreur Y500006 avec l'email "([^"]+)"$/,
    code: (t, email) => {
      const link = t.memory.supportLink;
      if (!link) throw new Error("no support link is read");
      t.warn(
        t.scenarioLine,
        "the validation constraint and the identity are asserted from the cypress step definition, not from the step text",
      );
      const sent = { ...defaultAccount(), sub: "1" };
      t.account = { ...sent, ...t.account };
      const readReport = t.import("#testing", "invalidIdentityReport");
      const report = t.fresh("report");
      const identity = t.fresh("identity");
      const expected = Object.fromEntries(
        Object.entries({ ...sent, email: t.value(email) }).sort(([a], [b]) =>
          a < b ? -1 : 1,
        ),
      );
      return [
        () => `const ${report} = ${readReport}(${link}?.body);`,
        `assert.ok(${report});`,
        `assert.deepEqual(${report}.constraints, [{ isEmail: "email must be an email" }]);`,
        `const { aud, exp, iat, iss, ...${identity} } = ${report}.identity;`,
        `assert.deepEqual(${identity}, ${t.js(expected)});`,
      ];
    },
  },
];
