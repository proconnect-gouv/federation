import { NestJsDependencyInjectionWrapper } from "#libs/common";
import { ConfigService } from "#libs/config";
import { SessionConfig } from "#libs/session";
import { AppConfig } from "#src";
import { DynamicModule } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import CookieParser from "cookie-parser";
import { renderFile } from "ejs";
import { urlencoded } from "express";
import helmet from "helmet";
import { join } from "path";
import { dropUnknownForwardedHost } from "./middlewares/drop-unknown-forwarded-host";

export function configureApp(
  app: NestExpressApplication,
  configService: ConfigService,
  appModule: DynamicModule,
) {
  const {
    urlPrefix,
    assetsPaths,
    viewsPaths,
    assetsDsfrPaths,
    assetsCacheTtl,
    matomoEnabled,
    fqdn,
    fqdnAlt,
    contentSecurityPolicy: {
      defaultSrc,
      styleSrc,
      scriptSrc,
      connectSrc,
      frameAncestors,
      imgSrc,
    },
  } = configService.get<AppConfig>("App");

  /**
   * @see https://expressjs.com/fr/api.html#app.set
   * @see https://github.com/expressjs/express/issues/3361
   */
  app.set("query parser", "simple");

  app.setGlobalPrefix(urlPrefix);

  // First, so that no later middleware reads a spoofed host.
  app.use(dropUnknownForwardedHost([fqdn, fqdnAlt].filter(Boolean)));

  /**
   * Protect app from common risks
   * @see https://helmetjs.github.io/
   */
  app.use(helmet());
  app.use(
    helmet.contentSecurityPolicy({
      directives: {
        defaultSrc,
        styleSrc,
        scriptSrc,
        connectSrc,
        frameAncestors,
        imgSrc,
        /**
         * We should be able to call to any domain that we need (SPs, IdPs, rnipp), the default "self"
         * is too restricting. We don't have a precise domain to restrain to.
         */
        formAction: null,
      },
    }),
  );
  app.use(helmet.permittedCrossDomainPolicies());

  /**
   * The security concern is on bodyParser.json (see the `bodyParser: false` comment in main.ts).
   * In the application, only the "urlencoded" form is necessary.
   * therefore, we only activate the "body.urlencoded" middleware
   *
   * JSON parsing exists in our app, but it is handled by `jose`.
   *
   * Desactivate extended "qs" parser to prevent prototype pollution hazard.
   * @see body-parser.md in the project doc folder for further informations.
   */
  app.use(urlencoded({ extended: false }));

  app.engine("ejs", renderFile);
  app.setViewEngine("ejs");
  app.set(
    "views",
    viewsPaths.map((viewsPath) => {
      return join(__dirname, viewsPath, "views");
    }),
  );

  app.setLocal("matomoEnabled", matomoEnabled);

  app.set("trust proxy", 1);

  /**
   * @TODO #1203 All below useStaticAssets functions need to be removed (until line 146) when webpack has been configured to load assets from @gouvfr/dsfr package
   * @ticket FC-1203
   */
  assetsDsfrPaths.forEach(({ assetPath, prefix }) => {
    app.useStaticAssets(join(__dirname, assetPath), {
      maxAge: assetsCacheTtl * 1000,
      prefix,
    });
  });

  assetsPaths.forEach((assetsPath) => {
    app.useStaticAssets(join(__dirname, assetsPath, "public"), {
      maxAge: assetsCacheTtl * 1000,
    });
  });

  const { cookieSecrets } = configService.get<SessionConfig>("Session");
  app.use(CookieParser(cookieSecrets));

  NestJsDependencyInjectionWrapper.use(app.select(appModule));
}
