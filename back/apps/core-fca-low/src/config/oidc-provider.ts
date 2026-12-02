import { ConfigParser } from "#libs/config";
import {
  OidcProviderConfig,
  OidcProviderPrompt,
  OidcProviderRoutes,
} from "#libs/oidc-provider";

const env = new ConfigParser(process.env, "OidcProvider");

const oidcProviderConfig: OidcProviderConfig = {
  allowedPrompt: [
    OidcProviderPrompt.LOGIN,
    OidcProviderPrompt.CONSENT,
    OidcProviderPrompt.NONE,
  ],
  cookies: {
    keys: env.json("COOKIES_KEYS"),
    long: {
      sameSite: "lax",
      signed: true,
      path: "/",
    },
    short: {
      sameSite: "lax",
      signed: true,
      path: "/",
    },
  },
  errorUriBase: env.string("ERROR_URI_BASE"),
  forcedPrompt: [OidcProviderPrompt.LOGIN],
  issuer: `https://${process.env.FQDN}${env.string("PREFIX")}`,
  jwks: {
    keys: [
      ...env.json("CRYPTO_SIG_ES256_PRIV_KEYS"),
      ...env.json("CRYPTO_SIG_RS256_PRIV_KEYS"),
    ],
  },
  prefix: env.string("PREFIX"),
  routes: {
    authorization: OidcProviderRoutes.AUTHORIZATION,
    code_verification: OidcProviderRoutes.CODE_VERIFICATION,
    device_authorization: OidcProviderRoutes.DEVICE_AUTHORIZATION,
    end_session: OidcProviderRoutes.END_SESSION,
    introspection: OidcProviderRoutes.INTROSPECTION,
    jwks: OidcProviderRoutes.JWKS,
    registration: OidcProviderRoutes.REGISTRATION,
    revocation: OidcProviderRoutes.REVOCATION,
    token: OidcProviderRoutes.TOKEN,
    userinfo: OidcProviderRoutes.USERINFO,
  },
  supportedAcrValues: [
    "eidas0",
    "eidas0-mfa",
    "eidas1",
    "eidas1-mfa",
    "eidas2",
    "eidas3",
    "https://proconnect.gouv.fr/assurance/certification-dirigeant",
  ],
  acrValuesThatRequireNewSession: ["eidas2", "eidas3"],
  advertisedClaims: {
    amr: ["amr"],
    uid: ["uid"],
    openid: ["sub"],
    given_name: ["given_name"],
    email: ["email"],
    phone: ["phone_number"],
    organizational_unit: ["organizational_unit"],
    siren: ["siren"],
    siret: ["siret"],
    usual_name: ["usual_name"],
    belonging_population: ["belonging_population"],
    chorusdt: ["chorusdt:matricule", "chorusdt:societe"],
    idp_id: ["idp_id"],
    roles: ["roles"],
    organization_label: ["organization_label"],
    groups: ["groups"],
    custom: ["custom"],

    lasuite_visio: ["lasuite_visio"],
    "lasuite_visio:rooms:create": ["lasuite_visio:rooms:create"],
    "lasuite_visio:rooms:list": ["lasuite_visio:rooms:list"],
    "lasuite_visio:rooms:retrieve": ["lasuite_visio:rooms:retrieve"],
    "lasuite_visio:rooms:update": ["lasuite_visio:rooms:update"],
    "lasuite_visio:rooms:delete": ["lasuite_visio:rooms:delete"],
  },
  unadvertisedClaims: {
    idp_acr: ["idp_acr"],
  },
  // Global request timeout used for any outgoing app requests.
  timeout: parseInt(process.env.REQUEST_TIMEOUT, 10),
};

export default oidcProviderConfig;
