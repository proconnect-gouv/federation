/**
 * The CSV files the admin writes to the private S3 bucket for the networks
 * that cannot reach the Internet, so neither Grist (RIE): one file per table,
 * network and environment, `grist/<table>_<network>_<environment>.csv`,
 * overwritten at each edit of the providers, and deleted by
 * `publish-to-grist` once published.
 *
 * The columns are the ids of the columns of the Grist tables, in the order the
 * admin writes them (`admin/src/grist-publisher/grist-records.ts`).
 */

/** Folder of the private S3 bucket holding the CSV files for Grist. */
export const GRIST_S3_PREFIX = "grist/";

export const IDENTITY_PROVIDER_FILE = "fournisseurs-d-identite";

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

export const SERVICE_PROVIDER_FILE = "fournisseurs-de-service";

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
