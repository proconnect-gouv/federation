import { z } from "zod";
import { projectionOf, type GristTarget } from "./grist-records.ts";

/** Start of the names of the CSV files, followed by `_k8s-<nubo env>_<YYYYMMDD>.csv`. */
export const IDENTITY_PROVIDER_FILE = "fournisseurs-d-identite";

export const IDENTITY_PROVIDER_COLLECTION = "provider";

/** Fields of the admin `IdentityProviderFromDb` published to Grist. */
export const identityProviderSchema = z.object({
  uid: z.string(),
  title: z.string(),
  active: z.boolean(),
  discoveryUrl: z.string().nullish(),
  attachedEmailDomains: z.array(z.string()),
  siret: z.string(),
  id_token_signed_response_alg: z.string().nullish(),
  userinfo_signed_response_alg: z.string().nullish(),
  isRoutingEnabled: z.boolean(),
  supportEmail: z.string().nullish(),
  useTheHyyyperbridge: z.boolean(),
  isEntraID: z.boolean(),
  isMfaCompliant: z.boolean(),
  mfaComplianceNote: z.string().nullish(),
});

export type IdentityProviderDocument = z.infer<typeof identityProviderSchema>;

export const IDENTITY_PROVIDER_PROJECTION = projectionOf(
  identityProviderSchema,
);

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

export type IdentityProviderRecord = Record<
  (typeof IDENTITY_PROVIDER_COLUMNS)[number],
  string
>;

/** Same as `transformIdentityProviderToGristRecord` of the admin. */
export function toIdentityProviderRecord(
  idp: IdentityProviderDocument,
  target: GristTarget,
): IdentityProviderRecord {
  return {
    Reseau: target.networkName,
    Environnement: target.environmentName,
    UID: idp.uid,
    Titre: idp.title,
    Actif: idp.active ? "Oui" : "Non",
    URL_de_decouverte: idp.discoveryUrl || "",
    Liste_des_FQDN: idp.attachedEmailDomains.join("\n"),
    SIRET_par_defaut: idp.siret,
    Alg_ID_token: idp.id_token_signed_response_alg || "",
    Alg_userinfo: idp.userinfo_signed_response_alg || "",
    Routage_active: idp.isRoutingEnabled ? "Oui" : "Non",
    Adresse_e_mail_de_support: idp.supportEmail || "",
    Utilisation_de_l_hyyyperbridge: idp.useTheHyyyperbridge ? "Oui" : "Non",
    Entra_ID: idp.isEntraID ? "Oui" : "Non",
    MFA_compliant: idp.isMfaCompliant ? "Oui" : "Non",
    MFA_compliance_note: idp.mfaComplianceNote || "",
  };
}
