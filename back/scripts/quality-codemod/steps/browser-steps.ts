import type { StepEntry } from "../index.ts";

const REFRESHED_ROUTES: Record<string, string> = {
  identityProvider: "GET /api/v2/identity-provider-selection",
  interaction: "GET /api/v2/interaction/:uid",
  signedIn: "GET /api/v2/verify-email",
};

export const steps: StepEntry[] = [
  {
    expression: "j'attends {int} secondes",
    code: (t, seconds) =>
      `await ${t.import("node:timers/promises", "setTimeout")}(${Number(t.literal(seconds)) * 1000});`,
  },
  {
    expression: /^je rafraîchis la page$/,
    code: (t) => {
      const last = t.page.stages.at(-1);
      if (!last) throw new Error("no page to refresh");
      const response = t.responseOf(last);
      const pagePath = t.import("#testing", "pagePath");
      return last.name === "identityProvider"
        ? t.navigate(
            REFRESHED_ROUTES.identityProvider,
            t.get(`${response}.headers.location`),
          )
        : t.navigate(
            last.route ?? REFRESHED_ROUTES[last.name],
            t.get(`${pagePath}(${response})`),
          );
    },
  },
];
