import { ConfigService } from "#libs/config";
import { NestLoggerService } from "#libs/logger";
import { AppConfig, CoreFcaConfig } from "#src";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { createServer } from "https";
import { AppModule } from "./app.module";
import config from "./config";
import { configureApp } from "./configure-app";
import { createMaintenanceAppFromConfig } from "./maintenance/maintenance";

async function bootstrap() {
  const configService = new ConfigService({
    config,
    schema: CoreFcaConfig,
  });
  const {
    maintenanceMode,
    httpsOptions: { key, cert },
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

  configureApp(app, configService, appModule);

  await app.listen(3000);
}

void bootstrap();
