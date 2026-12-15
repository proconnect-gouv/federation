import { NestJsDependencyInjectionWrapper } from "#libs/common";
import { ConfigService } from "#libs/config";
import { NestLoggerService } from "#libs/logger";
import { SessionConfig } from "#libs/session";
import { AppConfig, CoreFcaConfig } from "#src";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import CookieParser from "cookie-parser";
import { renderFile } from "ejs";
import { urlencoded } from "express";
import helmet from "helmet";
import { createServer } from "https";
import { join } from "path";
import { AppModule } from "./app.module";
import config from "./config";
import { createMaintenanceAppFromConfig } from "./maintenance/maintenance";
import { dropUnknownForwardedHost } from "./middlewares/drop-unknown-forwarded-host";

async function bootstrap() {
  const configService = new ConfigService({
    config,
    schema: CoreFcaConfig,
  });
  const {
    urlPrefix,
    assetsPaths,
    viewsPaths,
    assetsDsfrPaths,
    assetsCacheTtl,
    matomoEnabled,
    maintenanceMode,
    fqdn,
    fqdnAlt,
    httpsOptions: { key, cert },
    contentSecurityPolicy: {
      defaultSrc,
      styleSrc,
      scriptSrc,
      connectSrc,
      frameAncestors,
      imgSrc,
    },
  } = configService.get<AppConfig>("App");

  const httpsOptions = key && cert ? { key, cert } : null;

  if (maintenanceMode) {
    const maintenanceApp = createMaintenanceAppFromConfig(
      configService,
      __dirname,
    );
    (httpsOptions
      ? createServer(httpsOptions, maintenanceApp)
      : maintenanceApp
    ).listen(3000);
    console.warn("Maintenance mode enabled: only serving maintenance page");
    return;
  }

  const appModule = AppModule.forRoot(configService);

  const app = await NestFactory.create<NestExpressApplication>(appModule, {
    /**
     * We need to handle the bodyParser ourself because of prototype pollution risk with `body-parser` library.
     *
     * Track the handling of this issue on `body-parser` repositoty:
     * @see https://github.com/expressjs/body-parser/issues/347
     *
     * Description of the vulnerability:
     * @see https://gist.github.com/rgrove/3ea9421b3912235e978f55e291f19d5d/revisions
     *
     * More general explanation about prototype pollution/poising:
     * @see https://medium.com/intrinsic/javascript-prototype-poisoning-vulnerabilities-in-the-wild-7bc15347c96
     */
    bodyParser: false,
    httpsOptions,
    bufferLogs: true,
  });

  const logger = await app.resolve(NestLoggerService);

  app.useLogger(logger);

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
   * The security concern is on bodyParser.json (see upper comment).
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

  await app.listen(3000);
}

void bootstrap();
