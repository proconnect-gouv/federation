import { isString } from "lodash";
import { IdentityProviderFromDb } from "../identity-provider/identity-provider.mongodb.entity";
import { ServiceProviderFromDb } from "../service-provider/service-provider.mongodb.entity";
import { IdentityProviderGristRecord } from "./interface/identity-provider-grist-record.interface";
import { ServiceProviderGristRecord } from "./interface/service-provider-grist-record.interface";

/** The `Reseau` and `Environnement` columns of the published records. */
export interface GristTarget {
  networkName: string;
  environmentName: string;
}

/** Columns of the Grist identity providers table, in the CSV order. */
export const IDENTITY_PROVIDER_GRIST_COLUMNS: readonly (keyof IdentityProviderGristRecord)[] =
  [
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
  ];

/** Columns of the Grist service providers table, in the CSV order. */
export const SERVICE_PROVIDER_GRIST_COLUMNS: readonly (keyof ServiceProviderGristRecord)[] =
  [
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
  ];

export function toIdentityProviderGristRecord(
  identityProvider: IdentityProviderFromDb,
  { networkName, environmentName }: GristTarget,
): IdentityProviderGristRecord {
  return {
    Reseau: networkName,
    Environnement: environmentName,
    UID: identityProvider.uid,
    Titre: identityProvider.title,
    Actif: identityProvider.active ? "Oui" : "Non",
    URL_de_decouverte: isString(identityProvider.discoveryUrl)
      ? identityProvider.discoveryUrl
      : "",
    Liste_des_FQDN: identityProvider.attachedEmailDomains.join("\n"),
    SIRET_par_defaut: identityProvider.siret || "",
    Alg_ID_token: identityProvider.id_token_signed_response_alg || "",
    Alg_userinfo: identityProvider.userinfo_signed_response_alg || "",
    Routage_active: identityProvider.isRoutingEnabled ? "Oui" : "Non",
    Adresse_e_mail_de_support: identityProvider.supportEmail || "",
    Utilisation_de_l_hyyyperbridge: identityProvider.useTheHyyyperbridge
      ? "Oui"
      : "Non",
    Entra_ID: identityProvider.isEntraID ? "Oui" : "Non",
    MFA_compliant: identityProvider.isMfaCompliant ? "Oui" : "Non",
    MFA_compliance_note: identityProvider.mfaComplianceNote || "",
  };
}

export function toServiceProviderGristRecord(
  serviceProvider: ServiceProviderFromDb,
  { networkName, environmentName }: GristTarget,
): ServiceProviderGristRecord {
  return {
    Reseau: networkName,
    Environnement: environmentName,
    UID: serviceProvider.key,
    Nom: serviceProvider.name,
    Actif: serviceProvider.active ? "Oui" : "Non",
    Accepte_le_prive: serviceProvider.type === "private" ? "Oui" : "Non",
    Liste_des_URL_de_callback: serviceProvider.redirect_uris.join("\n"),
    Liste_des_URL_de_logout:
      serviceProvider.post_logout_redirect_uris.join("\n"),
    Alg_ID_token: serviceProvider.id_token_signed_response_alg || "",
    Alg_userinfo: serviceProvider.userinfo_signed_response_alg || "",
    Scopes: serviceProvider.scopes.join(", "),
  };
}
