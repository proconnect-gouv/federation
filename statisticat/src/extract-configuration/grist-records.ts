/**
 * Port of the record transformations of the admin `GristPublisherService`:
 * the CSV columns are the ids of the columns of the Grist tables the admin
 * publishes to, so that both feed the same Grist document.
 *
 * Only the fields listed in the projections are read from Mongo: secrets
 * (`client_secret`, …) never leave the database.
 */

/** Folder of the private S3 bucket holding the CSV files for Grist. */
export const GRIST_S3_PREFIX = "grist/";

/** Start of the names of the CSV files, followed by `_k8s-<nubo env>_<YYYYMMDD>.csv`. */
export const IDENTITY_PROVIDER_FILE = "fournisseurs-d-identite";
export const SERVICE_PROVIDER_FILE = "fournisseurs-de-service";

export const IDENTITY_PROVIDER_COLLECTION = "provider";
export const SERVICE_PROVIDER_COLLECTION = "client";

export const IDENTITY_PROVIDER_PROJECTION = {
  _id: 0,
  uid: 1,
  title: 1,
  active: 1,
  discoveryUrl: 1,
  attachedEmailDomains: 1,
  siret: 1,
  id_token_signed_response_alg: 1,
  userinfo_signed_response_alg: 1,
  isRoutingEnabled: 1,
  supportEmail: 1,
  useTheHyyyperbridge: 1,
  isEntraID: 1,
  isMfaCompliant: 1,
  mfaComplianceNote: 1,
} as const;

export const SERVICE_PROVIDER_PROJECTION = {
  _id: 0,
  key: 1,
  name: 1,
  active: 1,
  type: 1,
  redirect_uris: 1,
  post_logout_redirect_uris: 1,
  id_token_signed_response_alg: 1,
  userinfo_signed_response_alg: 1,
  scopes: 1,
} as const;

type Projected<T> = { [K in Exclude<keyof T, "_id">]?: unknown };

export type IdentityProviderDocument = Projected<
  typeof IDENTITY_PROVIDER_PROJECTION
>;
export type ServiceProviderDocument = Projected<
  typeof SERVICE_PROVIDER_PROJECTION
>;

export const IDENTITY_PROVIDER_COLUMNS = [
  "Reseau",
  "Environnement",
  "UID",
  "Titre",
  "Actif",
  "URL_de_decouverte",
  "Liste_des_FQDN",
  "SIRET_par_defaut",
  "Alg_ID_token",
  "Alg_userinfo",
  "Routage_active",
  "Adresse_e_mail_de_support",
  "Utilisation_de_l_hyyyperbridge",
  "Entra_ID",
  "MFA_compliant",
  "MFA_compliance_note",
] as const;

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

export type IdentityProviderRecord = Record<
  (typeof IDENTITY_PROVIDER_COLUMNS)[number],
  string
>;
export type ServiceProviderRecord = Record<
  (typeof SERVICE_PROVIDER_COLUMNS)[number],
  string
>;

export interface GristTarget {
  /** `Reseau` column, e.g. "rie". */
  networkName: string;
  /** `Environnement` column, e.g. "production". */
  environmentName: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function yesNo(value: unknown): "Oui" | "Non" {
  return value ? "Oui" : "Non";
}

function list(value: unknown, separator: string): string {
  return Array.isArray(value) ? value.map(String).join(separator) : "";
}

export function toIdentityProviderRecord(
  idp: IdentityProviderDocument,
  target: GristTarget,
): IdentityProviderRecord {
  return {
    Reseau: target.networkName,
    Environnement: target.environmentName,
    UID: text(idp.uid),
    Titre: text(idp.title),
    Actif: yesNo(idp.active),
    URL_de_decouverte: text(idp.discoveryUrl),
    Liste_des_FQDN: list(idp.attachedEmailDomains, "\n"),
    SIRET_par_defaut: text(idp.siret),
    Alg_ID_token: text(idp.id_token_signed_response_alg),
    Alg_userinfo: text(idp.userinfo_signed_response_alg),
    Routage_active: yesNo(idp.isRoutingEnabled),
    Adresse_e_mail_de_support: text(idp.supportEmail),
    Utilisation_de_l_hyyyperbridge: yesNo(idp.useTheHyyyperbridge),
    Entra_ID: yesNo(idp.isEntraID),
    MFA_compliant: yesNo(idp.isMfaCompliant),
    MFA_compliance_note: text(idp.mfaComplianceNote),
  };
}

export function toServiceProviderRecord(
  sp: ServiceProviderDocument,
  target: GristTarget,
): ServiceProviderRecord {
  return {
    Reseau: target.networkName,
    Environnement: target.environmentName,
    UID: text(sp.key),
    Nom: text(sp.name),
    Actif: yesNo(sp.active),
    Accepte_le_prive: yesNo(sp.type === "private"),
    Liste_des_URL_de_callback: list(sp.redirect_uris, "\n"),
    Liste_des_URL_de_logout: list(sp.post_logout_redirect_uris, "\n"),
    Alg_ID_token: text(sp.id_token_signed_response_alg),
    Alg_userinfo: text(sp.userinfo_signed_response_alg),
    Scopes: list(sp.scopes, ", "),
  };
}
