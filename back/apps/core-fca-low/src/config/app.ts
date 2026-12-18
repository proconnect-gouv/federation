import { ConfigParser } from "#libs/config";
import { AppConfig } from "#src";

const env = new ConfigParser(process.env, "App");

const appConfig: AppConfig = {
  name: "CORE_FCA_LOW",
  urlPrefix: "/api/v2",
  assetsPaths: env.json("ASSETS_PATHS"),
  assetsDsfrPaths: env.json("DSFR_ASSETS_PATHS"),
  assetsCacheTtl: env.number("ASSETS_CACHE_TTL"),
  viewsPaths: env.json("VIEWS_PATHS"),
  httpsOptions: {
    key: env.file("HTTPS_SERVER_KEY", true),
    cert: env.file("HTTPS_SERVER_CERT", true),
  },
  fqdn: process.env.FQDN,
  defaultIdpId: env.string("DEFAULT_IDP_UID"),
  defaultIdpAliasIds: env.stringArray("DEFAULT_IDP_ALIAS_UIDS"),
  spAuthorizedAttachedEmailDomainsConfigs: env.json(
    "SP_AUTHORIZED_ATTACHED_EMAIL_DOMAINS_CONFIGS",
  ),
  defaultEmailRenater: env.string("DEFAULT_EMAIL_RENATER"),
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    styleSrc: ["'self'"],
    scriptSrc: ["'self'", "blob:"],
    connectSrc: ["'self'", "stats.data.gouv.fr"],
    frameAncestors: [],
    imgSrc: ["'self'", "data:", "stats.data.gouv.fr"],
  },
  displayTestEnvWarning: env.boolean("FEATURE_DISPLAY_TEST_ENV_WARNING"),
  displayMaintenanceNotice: env.boolean("FEATURE_DISPLAY_MAINTENANCE_NOTICE"),
  maintenanceNoticeDatetime: env.string("MAINTENANCE_NOTICE_DATETIME"),
  maintenanceNoticeDuration: env.string("MAINTENANCE_NOTICE_DURATION"),
  maintenanceMode: env.boolean("FEATURE_MAINTENANCE_MODE"),
  maintenanceModeText: env.string("MAINTENANCE_MODE_TEXT"),
  matomoEnabled: env.boolean("FEATURE_MATOMO_ENABLED") ?? true,
  acceptUnlistedEmailDomains: env.boolean(
    "FEATURE_ACCEPT_UNLISTED_EMAIL_DOMAINS",
  ),
  defaultRedirectUri: "https://www.proconnect.gouv.fr",
  supportEmail: "support+federation@proconnect.gouv.fr",
  idpRoutingForcingEmailSuffix: "+proconnect",
  idpMfaComplianceForcingEmailSuffix: "+mfa",
  rieIpRanges: env.stringArray("RIE_IP_RANGES"),
  fqdnAlt: process.env.FQDN_ALT || undefined,
};

export default appConfig;
