import { isString } from "lodash";
import { IdentityProviderFromDb } from "../identity-provider/identity-provider.mongodb.entity";
import { ServiceProviderFromDb } from "../service-provider/service-provider.mongodb.entity";

type FieldKind = "non-empty string" | "string" | "list of strings";

/**
 * Fields read by `transformIdentityProviderToGristRecord` that have no default: a
 * missing one would throw, or publish "undefined" or an empty cell.
 */
const IDENTITY_PROVIDER_REQUIRED_FIELDS: Readonly<
  Partial<Record<keyof IdentityProviderFromDb, FieldKind>>
> = {
  uid: "non-empty string",
  title: "string",
  attachedEmailDomains: "list of strings",
};

/** Same as `IDENTITY_PROVIDER_REQUIRED_FIELDS`, for `transformServiceProviderToGristRecord`. */
const SERVICE_PROVIDER_REQUIRED_FIELDS: Readonly<
  Partial<Record<keyof ServiceProviderFromDb, FieldKind>>
> = {
  key: "non-empty string",
  name: "string",
  redirect_uris: "list of strings",
  post_logout_redirect_uris: "list of strings",
  scopes: "list of strings",
};

function hasKind(value: unknown, kind: FieldKind): boolean {
  switch (kind) {
    case "non-empty string":
      return isString(value) && value.length > 0;
    case "string":
      return isString(value);
    case "list of strings":
      return Array.isArray(value) && value.every(isString);
  }
}

function findMalformedDocuments<Provider extends { _id?: unknown }>(
  providers: Provider[],
  requiredFields: Readonly<Partial<Record<keyof Provider, FieldKind>>>,
): string[] {
  return providers.flatMap((provider) => {
    const problems = Object.entries(requiredFields)
      .filter(
        ([field, kind]) =>
          !hasKind(provider[field as keyof Provider], kind as FieldKind),
      )
      .map(([field, kind]) => `${field} is not a ${kind}`);
    return problems.length > 0
      ? [`${String(provider._id)}: ${problems.join(", ")}`]
      : [];
  });
}

/** One line per document that cannot be published, with its `_id`. */
export function findMalformedIdentityProviders(
  identityProviders: IdentityProviderFromDb[],
): string[] {
  return findMalformedDocuments(
    identityProviders,
    IDENTITY_PROVIDER_REQUIRED_FIELDS,
  );
}

/** One line per document that cannot be published, with its `_id`. */
export function findMalformedServiceProviders(
  serviceProviders: ServiceProviderFromDb[],
): string[] {
  return findMalformedDocuments(
    serviceProviders,
    SERVICE_PROVIDER_REQUIRED_FIELDS,
  );
}
