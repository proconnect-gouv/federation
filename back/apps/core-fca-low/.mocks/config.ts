import { TransportType } from "#libs/mailer/enums/transport-type.enum";
import { RateLimiterKeyPrefix } from "#libs/rate-limiter";
import { CoreFcaConfig, CoreFcaSession } from "#src";
import { sessionMiddlewareIncludedRoutes } from "#src/config/session";

// Values mirror docker/compose/shared/.env/base-app.env +
// docker/compose/fca-low/.env/core.env (the real dev config for this
// app), minus anything only needed for HTTPS/file-backed secrets.
// Emails and secret-looking values are explicitly fake (PR review:
// copied real-looking ones raise needless suspicion).
// Exception: `clientSecretEncryptKey` must stay the key the fixture
// seeds' `client_secret` blobs were encrypted with (re-encrypted with
// the fake key when the seeds land).
const TEST_CONFIG: CoreFcaConfig = {
  App: {
    name: "CORE_FCA_LOW",
    urlPrefix: "/api/v2",
    httpsOptions: {},
    fqdn: "core-fca-low.docker.dev-franceconnect.fr",
    viewsPaths: ["."],
    assetsPaths: ["."],
    assetsDsfrPaths: [
      {
        assetPath: "../../../node_modules/@gouvfr/dsfr/dist/dsfr",
        prefix: "/dsfr",
      },
      {
        assetPath: "../../../node_modules/@gouvfr/dsfr/dist/fonts",
        prefix: "/fonts",
      },
      {
        assetPath: "../../../node_modules/@gouvfr/dsfr/dist/icons",
        prefix: "/icons",
      },
      {
        assetPath: "../../../node_modules/@gouvfr/dsfr/dist/utility/icons",
        prefix: "/utility",
      },
    ],
    defaultIdpId: "71144ab3-ee1a-4401-b7b3-79b44f7daeeb",
    spAuthorizedAttachedEmailDomainsConfigs: [
      {
        spId: "6495f347513b860e6b931fae4a1ba70c8489a558a0fc74ecdc094d48a4035e77",
        spName: "FSA3-LOW",
        spContact: "serviceclient@fsa3-low.fr",
        authorizedAttachedEmailDomains: ["fia1.fr", "fia2.fr"],
      },
    ],
    defaultEmailRenater: "test@renater.agentconnect.gouv.fr",
    contentSecurityPolicy: {
      connectSrc: [],
      defaultSrc: [],
      styleSrc: [],
      scriptSrc: [],
      frameAncestors: [],
      imgSrc: [],
    },
    defaultRedirectUri: "https://www.proconnect.gouv.fr",
    supportEmail: "support+federation@proconnect.gouv.fr",
    idpRoutingForcingEmailSuffix: "+proconnect",
    idpMfaComplianceForcingEmailSuffix: "+mfa",
    displayTestEnvWarning: false,
    displayMaintenanceNotice: false,
    rieIpRanges: [],
    defaultIdpAliasIds: [],
  },
  ApiEntreprise: {
    token: "CeciEstUnTokenDeTest",
    baseUrl: "https://entreprise.api.gouv.fr",
    shouldMockApi: true,
    featureFetchOrganizationData: true,
    organizationSiret: "13002526500013",
    cachedTTL: 86400000,
    cacheTTLWhenApiEntrepriseIsDown: 7776000000,
  },
  CrossDeviceAuthentication: {
    emojiAlphabet: [
      { symbol: "🐶", label: "Chien" },
      { symbol: "🐱", label: "Chat" },
      { symbol: "🦊", label: "Renard" },
      { symbol: "🐼", label: "Panda" },
      { symbol: "🍎", label: "Pomme" },
      { symbol: "🍌", label: "Banane" },
      { symbol: "🚗", label: "Voiture" },
      { symbol: "🚀", label: "Fusée" },
    ],
    emojiCodeLength: 4,
    requestExpirationDurationInMs: 5 * 60 * 1000,
    maxDelayBetweenRequestCreationAndVerificationStartInMs: 60 * 60 * 1000,
    xdaLink: "https://fsa1-low.docker.dev-franceconnect.fr/xda",
    newDeviceSignInSupportLink:
      "https://proconnect.crisp.help/fr/article/vous-avez-recu-un-e-mail-nouvel-appareil-verifie-sur-proconnect-3iqxw5/",
  },
  IpGeolocation: {
    baseUrl: "https://geoip.maxmind.com",
    accountId: "test-account-id",
    licenseKey: "test-license-key",
    shouldMockApi: true,
    timeoutInMs: 2000,
  },
  Exceptions: { prefix: "Y" },
  EmailValidator: {
    domainWhitelist: [],
    featureMxResolutionValidation: true,
  },
  EmailVerification: {
    isOtpEmailEnabled: true,
    tokenExpirationDurationInMs: 60 * 60 * 1000,
    verificationEmailCooldownBeforeResendInMs: 10 * 60 * 1000,
  },
  HyyyperbridgeBroker: {
    payloadEncoding: "base64",
    queue: "rie",
    queueOptions: { durable: true },
    requestTimeout: 6000,
    urls: ["amqp://fca-rie_user:fca-rie_user@172.16.6.1:5672/fca-rie"],
  },
  Logger: { threshold: "debug" },
  OidcProvider: {
    allowedPrompt: ["login", "consent", "none"],
    forcedPrompt: ["login"],
    cookies: {
      keys: [
        "CeciEstUnTokenDeTest-1",
        "CeciEstUnTokenDeTest-2",
        "CeciEstUnTokenDeTest-3",
        "CeciEstUnTokenDeTest-4",
      ],
      long: { sameSite: "lax", signed: true, path: "/" },
      short: { sameSite: "lax", signed: true, path: "/" },
    },
    errorUriBase:
      "https://github.com/numerique-gouv/proconnect-documentation/blob/main/doc_fs/troubleshooting-fs.md",
    issuer: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
    prefix: "/api/v2",
    routes: {
      authorization: "/authorize",
      code_verification: "/device",
      device_authorization: "/device/auth",
      end_session: "/session/end",
      introspection: "/token/introspection",
      jwks: "/jwks",
      pushed_authorization_request: "/request",
      registration: "/reg",
      revocation: "/token/revocation",
      token: "/token",
      userinfo: "/userinfo",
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
    timeout: 6000,
    jwks: {
      keys: [
        {
          alg: "ES256",
          crv: "P-256",
          x: "uRxO96Oqn0BEJZYua3rkM9ntzLbt_nDbq4hwSgOUomQ",
          y: "o9BoK63TMCGmXjOcCZbtOTmw5HdGiy5ZzY4Qo5KG638",
          d: "sMJDu7_nEjB0SwTKuKR8XiZPHvoUkem3rdgxP39kkfQ",
          kty: "EC",
          kid: "pkcs11:ES256:hsm",
          use: "sig",
        },
        {
          alg: "RS256",
          d: "IH8g5j42WjiU4T7vZx9UxaM7yzXdxLXUdb2yuiGMdgztBiZeXD_gjpeY-3bUCK4Z1DBVLYYhDGCnn50Skw-NdNV1y1HZnvCOEd-PGdtp_wR56RE8r-GRmjFRmcvmfgKmZjC3EuPFLlSieIYtlYiQ61SERkY05PYnpMOi8uOi4H6w_W9uzcCGR_NqGvg_HxIiMH35X4Ik-l8TSPirU-e1aGu4S-HHSQ_t1nbus-x_ybZ2kPi4y8-X_jlt5w8ekf0o0ffwJG3m8ln9X2I-OfX4PmUyQ9Lt3RqrKy8Dxv1Q60tCccPYlkjr7hgZltOvJHP3y0Spg_ntN0fK2HnwUF1YAQ",
          dp: "GWouW9uVUPKDj-OtR7gOOCOFY42YvUYxHjRvrW320txumcDm-CHB5Jpxh-ic2Vfn9bYmh5zZUUCx40N3dG88wXtNzNAUu1yYGU64ay0h2E_Wz0XNx4MhpSN78IXLJAdg1gWb08aVeCBjGbQpFPxTwM1-6235G49TssJKQiBJtVk",
          dq: "NIFBEP9NrPS6MyC8aj8W4BJPaPFH7r7OUKLaTSeaVeGyOzuNZ9XpmoofGehED1KKXQmSGraNvMny4fGEYP4rY-u8szMZsoR7ySottKStguMdOrFTyQM0zDmHLKHrBKpVIjLO2JcJjqh-GkplM1tOrpvVE9dKNC_KFQnHuvbIHxk",
          e: "AQAB",
          kid: "rs256-test",
          kty: "RSA",
          n: "k-XbHiKkRj0juvKkhD6BOeJxdzY0PcnVif5xoezGZJNlmfHboz1iGyrNI41cJrju-VqerpDBwFCRo-xpiACT_TUYeeDMh5OS0QZGbNg_DDQ2SQQVoz13ZC0m4c3xYpSO8sHxReG1OnxRBCLPkXXf7VLELI9GLAA5XhE0K1pFelhNtK3IPr6tU13VHHchRSB6s5WsA2lo8ElA-GHB89KFeO-tBxai1o2jLAtZMtu0obEipuQTlpwy_4cMXthQmoGN7ltrCUOp0zrPkLusrUX84NcnEfQ_zAwN-aLcbwL2216y_QXIkvQkA9q8hS-vN1WYmEAeWlnfGYYTNZ7j_VSqXQ",
          p: "yywl6TPPrU4lbDWfTUwxOFNclzuHLZ7lWCvm06VzAQnZ2KNnJO7jaD8lO9Xt8wh41ki0TEy5Dh1zmf32IQ9WpYFx-4_hYUheHZECnq6nbCkxP6j4u-QOf3EjaWoZadBP3DpD3lmZKPcreJN6oizdf4IVY2SBc_26fbhVk0jBCOU",
          q: "ulpxd44TDYXmvNdw9tQ4Df3NYsNpjCl--SdKNuZ_NaP4zbZHnQBIiwZqAUtg4-fmX5P1lAIO4YIxYd861RIR-BXbvp1COS2MM9LJmE1V_iagfN4UzQIB9feI2rwTOUNyJnVG2dSinwyc7KOIkkz5TXAdRsDgpWXyOwgCneQe3Bk",
          qi: "pm2_8f93DcbOEbb9hb2BeacZ3udK797iW78tj0IgzI2iOS98ubW_6v1SQxIoJ-0DzLyDZQkxOfPy7BEhe0kpXOF-nFftwyXPIQJU-JmXuxAygTP1XDZnrtFxXpFHhC5QDFHCbsjbZeAfSTgjh6oCKc39qTa6thiDu20uO9Ah7f0",
          use: "sig",
        },
      ],
    },
  },
  OidcClient: {
    timeout: 6000,
    jwks: { keys: [] },
    postLogoutRedirectUri:
      "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    redirectUri:
      "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/oidc-callback",
    enableHyyyperbridge: false,
  },
  Mailer: {
    fromEmail: "no-reply@example.com",
    fromName: "NE PAS RÉPONDRE",
    emailSubjectPrefix: "Test - ",
    transport: TransportType.SMTP,
  },
  Mongoose: {
    // overridden per-test with the in-memory replset URI, see test-bench.ts
    user: "fc",
    password: "pass",
    hosts: "mongo:27017",
    database: "core-fca-low",
    options: {
      authSource: "core-fca-low",
      tls: false,
      tlsAllowInvalidCertificates: false,
      tlsAllowInvalidHostnames: false,
    },
    watcherDebounceWaitDuration: 0,
  },
  RateLimiter: {
    rateLimiterParams: [
      {
        keyPrefix: RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        points: 10,
        duration: 5 * 60,
      },
      {
        keyPrefix: RateLimiterKeyPrefix.XDA_CREATE_REQUEST,
        points: 5,
        duration: 15 * 60,
      },
      {
        keyPrefix: RateLimiterKeyPrefix.XDA_NOT_REVIEWED_REQUESTS,
        points: 5,
        duration: 60 * 60,
      },
    ],
  },
  Redis: {
    host: "redis-pwd",
    port: 6379,
    password: "CeciEstUnMotDePasseDeTest",
    db: 4,
    sentinels: undefined,
    name: undefined,
    sentinelPassword: undefined,
    sentinelTLS: undefined,
    tls: undefined,
    enableTLSForSentinelMode: false,
  },
  Session: {
    encryptionKey: "CeciEstUneCleDeChiffrementTest32",
    prefix: "FCA-LOW-SESS:",
    cookieOptions: {
      signed: true,
      sameSite: "lax",
      httpOnly: true,
      secure: false,
    },
    cookieSecrets: [
      "CeciEstUnSecret1",
      "CeciEstUnSecret2",
      "CeciEstUnSecret3",
      "CeciEstUnSecret4",
    ],
    sessionCookieName: "pc_session_id",
    lifetime: 12 * 60 * 60,
    sessionIdLength: 64,
    middlewareExcludedRoutes: [],
    middlewareIncludedRoutes: sessionMiddlewareIncludedRoutes,
    templateExposed: { User: { spName: true, idpName: true } },
    defaultData: { User: {}, Csrf: {}, FlowSteps: {} },
    schema: CoreFcaSession,
  },
  ServiceProviderAdapterMongo: {
    clientSecretEncryptKey: "JZBlwxfKnbn/RV025aw+dQxk+xoQT+Yr",
  },
  IdentityProviderAdapterMongo: {
    clientSecretEncryptKey: "JZBlwxfKnbn/RV025aw+dQxk+xoQT+Yr",
    decryptClientSecretFeature: true,
  },
} as CoreFcaConfig;

export default TEST_CONFIG;
