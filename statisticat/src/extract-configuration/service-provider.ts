import { z } from "zod";
import { projectionOf, type GristTarget } from "./grist-records.ts";

/** Start of the names of the CSV files, followed by `_k8s-<nubo env>_<YYYYMMDD>.csv`. */
export const SERVICE_PROVIDER_FILE = "fournisseurs-de-service";

export const SERVICE_PROVIDER_COLLECTION = "client";

/** Fields of the admin `ServiceProviderFromDb` published to Grist. */
export const serviceProviderSchema = z.object({
  key: z.string(),
  name: z.string(),
  active: z.boolean(),
  type: z.string(),
  redirect_uris: z.array(z.string()),
  post_logout_redirect_uris: z.array(z.string()),
  id_token_signed_response_alg: z.string().nullish(),
  userinfo_signed_response_alg: z.string().nullish(),
  scopes: z.array(z.string()),
});

export type ServiceProviderDocument = z.infer<typeof serviceProviderSchema>;

export const SERVICE_PROVIDER_PROJECTION = projectionOf(serviceProviderSchema);

export const SERVICE_PROVIDER_COLUMNS = [
  "Reseau",
  "Environnement",
  "UID",
  "Nom",
  "Actif",
  "Accepte_le_prive",
  "Liste_des_URL_de_callback",
  "Liste_des_URL_de_logout",
  "Alg_ID_token",
  "Alg_userinfo",
  "Scopes",
] as const;

export type ServiceProviderRecord = Record<
  (typeof SERVICE_PROVIDER_COLUMNS)[number],
  string
>;

/** Same as `transformServiceProviderToGristRecord` of the admin. */
export function toServiceProviderRecord(
  sp: ServiceProviderDocument,
  target: GristTarget,
): ServiceProviderRecord {
  return {
    Reseau: target.networkName,
    Environnement: target.environmentName,
    UID: sp.key,
    Nom: sp.name,
    Actif: sp.active ? "Oui" : "Non",
    Accepte_le_prive: sp.type === "private" ? "Oui" : "Non",
    Liste_des_URL_de_callback: sp.redirect_uris.join("\n"),
    Liste_des_URL_de_logout: sp.post_logout_redirect_uris.join("\n"),
    Alg_ID_token: sp.id_token_signed_response_alg || "",
    Alg_userinfo: sp.userinfo_signed_response_alg || "",
    Scopes: sp.scopes.join(", "),
  };
}
