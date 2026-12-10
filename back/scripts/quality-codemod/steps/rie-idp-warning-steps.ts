import type { StepEntry } from "../index.ts";
import { assertPath, followRedirect } from "./pages.ts";

export const steps: StepEntry[] = [
  {
    expression: "la page d'avertissement d'utilisation du hybridge s'affiche",
    code: (t) => [
      ...followRedirect(t, "GET /api/v2/rie-idp-warning"),
      ...assertPath(t, "/api/v2/rie-idp-warning"),
    ],
  },
];
