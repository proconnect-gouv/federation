import type { StepEntry } from "../index.ts";

export const steps: StepEntry[] = [
  { expression: "les navigateurs sont réinitialisés", code: () => [] },
  {
    expression: "j'utilise le navigateur {string}",
    code: (t, name) => t.useBrowser(t.literal(name)),
  },
];
