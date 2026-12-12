import { ConfigParser } from "#libs/config";
import { OidcProviderRoutes } from "#libs/oidc-provider";
import { CookieOptions, exactRoute, SessionConfig } from "#libs/session";
import { CoreFcaSession, PollingRoutes, Routes } from "#src";

const env = new ConfigParser(process.env, "Session");

const cookieOptions: CookieOptions = {
  signed: true,
  sameSite: "lax",
  httpOnly: true,
  secure: true,
};

export const sessionMiddlewareIncludedRoutes = [
  // Connect flow
  OidcProviderRoutes.AUTHORIZATION,
  OidcProviderRoutes.AUTHORIZATION_RESUME,
  exactRoute(Routes.INTERACTION),
  Routes.REDIRECT_TO_IDP,
  Routes.OIDC_CALLBACK,
  Routes.INTERACTION_VERIFY,
  Routes.INTERACTION_ERROR,
  OidcProviderRoutes.REDIRECT_TO_SP,
  Routes.RIE_IDP_WARNING,
  Routes.CREATE_CROSS_DEVICE_AUTHENTICATION_REQUEST,
  Routes.CROSS_DEVICE_AUTHENTICATION_FLOW,
  Routes.CONTINUE_CROSS_DEVICE_AUTHENTICATION,
  PollingRoutes.CROSS_DEVICE_AUTHENTICATION_STATUS,
  Routes.CROSS_DEVICE_AUTHENTICATION_EMOJIS_DISPLAYED,
  Routes.PROCEED_TO_IDP,
  Routes.IDENTITY_PROVIDER_SELECTION,
  Routes.VERIFY_EMAIL,
  Routes.REVIEW_CROSS_DEVICE_AUTHENTICATION_REQUESTS,
  PollingRoutes.CROSS_DEVICE_AUTHENTICATION_NOT_REVIEWED_REQUESTS,

  // Disconnect flow
  exactRoute(OidcProviderRoutes.END_SESSION),
  Routes.OIDC_LOGOUT_CALLBACK,
];

const sessionConfig: SessionConfig = {
  encryptionKey: env.string("USERINFO_CRYPT_KEY"),
  prefix: "FCA-LOW-SESS:",
  cookieOptions,
  cookieSecrets: env.json("COOKIE_SECRETS"),
  sessionCookieName: "pc_session_id",
  lifetime: 12 * 60 * 60, // 12h
  sessionIdLength: 64,
  slidingExpiration: false,
  middlewareExcludedRoutes: [],
  middlewareIncludedRoutes: sessionMiddlewareIncludedRoutes,
  templateExposed: {
    User: { spName: true, idpName: true },
  },
  schema: CoreFcaSession,
};

export default sessionConfig;
