import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDefaultUser } from "../../../quality/cypress/support/common/helpers/user-helper.ts";
import type { IdentityProvider, ServiceProvider } from "./index.ts";

export { getDefaultUser };

const ACCOUNT_CLAIMS = [
  "belonging_population",
  "chorusdt:matricule",
  "chorusdt:societe",
  "given_name",
  "organizational_unit",
  "phone_number",
  "siren",
  "siret",
  "uid",
  "usual_name",
] as const;

const BACK = join(import.meta.dirname, "../..");
const FIXTURES = join(BACK, "../quality/cypress/fixtures/fca-low");
const readJson = (path: string) =>
  JSON.parse(readFileSync(join(FIXTURES, path), "utf8"));
const read = (path: string) => readFileSync(join(BACK, path), "utf8");

const cypressServiceProviders: {
  clientId: string;
  descriptions: string[];
  url: string;
}[] = readJson("docker/service-providers.json");
const cypressIdentityProviders: { descriptions: string[]; id: string }[] =
  readJson("docker/identity-providers.json");
const scopes: { description: string; scopes: string[] }[] =
  readJson("scopes.json");

const journey = read("testing/service-provider-journey.ts");
const mockSpQuery = {
  claims: new Function(`return ${/claims: (\{.+\}),/.exec(journey)?.[1]}`)(),
  clientId: /client_id: "(\w+)"/.exec(journey)?.[1],
};
const defaultIdpId = /defaultIdpId: "([^"]+)"/.exec(
  read("apps/core-fca-low/.mocks/config.ts"),
)?.[1];

export const DEFAULT_ID_TOKEN_CLAIMS: Record<string, unknown> =
  mockSpQuery.claims.id_token;

export const SUPPORTED_ACR_VALUES = [
  ...(/supportedAcrValues: \[([^\]]+)\]/
    .exec(read("apps/core-fca-low/src/config/oidc-provider.ts"))?.[1]
    .matchAll(/"([^"]+)"/g) ?? []),
].map((m) => m[1]);

export const ACR_VALUES_FOR_2FA =
  /ACR_VALUES_FOR_2FA:[\s\S]*?\.default\(\s*"([^"]+)"/
    .exec(read("../mock-service-provider/src/app.ts"))?.[1]
    .split(" ") ?? [];

const clamartSiret = /export const COMMUNE_DE_CLAMART_SIRET = "([^"]+)"/.exec(
  read("testing/test-bench.ts"),
)?.[1];
if (clamartSiret === undefined)
  throw new Error("testing/test-bench.ts has no COMMUNE_DE_CLAMART_SIRET");
export const COMMUNE_DE_CLAMART_SIRET = clamartSiret;

export const NAMED_VALUES: Record<string, string> = {
  [COMMUNE_DE_CLAMART_SIRET]: "COMMUNE_DE_CLAMART_SIRET",
};

export function defaultAccount(): Record<string, unknown> {
  const user = getDefaultUser();
  return {
    ...Object.fromEntries(ACCOUNT_CLAIMS.map((claim) => [claim, user[claim]])),
    ...user.custom,
  };
}

export function serviceProviderOf(description?: string): ServiceProvider {
  const clientId =
    description === undefined
      ? mockSpQuery.clientId
      : cypressServiceProviders.find((sp) =>
          sp.descriptions.includes(description),
        )?.clientId;
  const seed = Object.entries(serviceProviders).find(
    ([, sp]) => sp.key === clientId,
  );
  if (!seed) throw new Error(`no seeded service provider "${description}"`);
  return {
    isDefault: clientId === mockSpQuery.clientId,
    key: seed[0],
    userinfoSigned: seed[1].userinfo_signed_response_alg !== null,
  };
}

export function identityProviderOf(description: string) {
  const fixture = cypressIdentityProviders.find((idp) =>
    idp.descriptions.includes(description),
  );
  const seed = Object.entries(identityProviders).find(
    ([, idp]) => idp.uid === fixture?.id,
  );
  if (!seed) throw new Error(`no seeded identity provider "${description}"`);
  return seed[0];
}

export function identityProviderInfo(key: string): IdentityProvider {
  const idp = identityProviders[key as keyof typeof identityProviders];
  return {
    hasSiret: Boolean(idp.siret),
    isDefault: idp.uid === defaultIdpId,
    isMfaCompliant: idp.isMfaCompliant,
    key,
  };
}

export function identityProviderOfTitle(title: string) {
  const seed = Object.entries(identityProviders).find(([, idp]) =>
    idp.uid === defaultIdpId
      ? title === "Autre (via ProConnect Identité)"
      : idp.title === title,
  );
  if (!seed) throw new Error(`no seeded identity provider titled "${title}"`);
  return identityProviderInfo(seed[0]);
}

export function identityProviderOfEmail(
  email: string,
): IdentityProvider | undefined {
  const domain = email.split("@")[1].toLowerCase();
  const attached = Object.entries(identityProviders).filter(([, idp]) =>
    idp.attachedEmailDomains.includes(domain),
  );
  const routed = attached.length
    ? attached
    : Object.entries(identityProviders).filter(
        ([, idp]) => idp.uid === defaultIdpId,
      );
  return routed.length === 1 ? identityProviderInfo(routed[0][0]) : undefined;
}

export function scopeOf(description: string) {
  const scope = scopes.find((s) => s.description === description);
  if (!scope) throw new Error(`no scope "${description}" in scopes.json`);
  return scope.scopes;
}
