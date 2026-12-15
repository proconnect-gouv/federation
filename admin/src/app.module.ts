import { CsurfMiddleware } from "@nest-middlewares/csurf";
import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from "@nestjs/common";
import { RouteInfo } from "@nestjs/common/interfaces";
import { MulterModule } from "@nestjs/platform-express";
import { TypeOrmModule } from "@nestjs/typeorm";
import { memoryStorage } from "multer";
import { ConfigModule, ConfigService } from "nestjs-config";
import { ConsoleModule } from "nestjs-console";
import { resolve } from "path";
import { AccountController } from "./account/account.controller";
import { AccountModule } from "./account/account.module";
import { AppContextMiddleware } from "./app-context/middleware/app-context.middleware";
import { AppController } from "./app.controller";
import { AuthenticationController } from "./authentication/authentication.controller";
import { AuthenticationModule } from "./authentication/authentication.module";
import { AuthenticatedMiddleware } from "./authentication/middleware/authenticated.middleware";
import { TotpMiddleware } from "./authentication/middleware/totp.middleware";
import { TotpService } from "./authentication/totp/totp.service";
import { CliModule } from "./cli/cli.module";
import { ConfigurationController } from "./configuration/configuration.controller";
import { ConfigurationModule } from "./configuration/configuration.module";
import { FederationUserController } from "./federation-user/federation-user.controller";
import { FederationUserModule } from "./federation-user/federation-user.module";
import { HealthController } from "./health.controller";
import { IdentityProviderController } from "./identity-provider/identity-provider.controller";
import { IdentityProviderModule } from "./identity-provider/identity-provider.module";
import { LoggerModule } from "./logger/logger.module";
import { LocalsInterceptor } from "./meta/locals.interceptor";
import { ServiceProviderController } from "./service-provider/service-provider.controller";
import { ServiceProviderModule } from "./service-provider/service-provider.module";

@Module({
  imports: [
    AuthenticationModule,
    ConsoleModule,
    CliModule,
    IdentityProviderModule,
    ServiceProviderModule,
    AccountModule,
    FederationUserModule,
    LoggerModule,
    ConfigurationModule,
    ConfigModule.load(resolve(__dirname, "config", "**/!(*.d).{ts,js}")),
    TypeOrmModule.forRootAsync({
      useFactory: (config: ConfigService) => config.get("database"),
      inject: [ConfigService],
    }),
    TypeOrmModule.forRootAsync({
      useFactory: (config: ConfigService) => config.get("mongo-database"),
      inject: [ConfigService],
      name: "fc-mongo",
    }),
    MulterModule.register({
      storage: memoryStorage(),
    }),
  ],
  providers: [LocalsInterceptor, TotpService],
  controllers: [AppController, HealthController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): MiddlewareConsumer | void {
    CsurfMiddleware.configure({});
    consumer
      .apply(AppContextMiddleware, AuthenticatedMiddleware, CsurfMiddleware)
      .forRoutes(
        AppController,
        IdentityProviderController,
        ServiceProviderController,
        FederationUserController,
        AccountController,
        ConfigurationController,
      );

    consumer.apply(CsurfMiddleware).forRoutes(AuthenticationController);

    consumer.apply(AppContextMiddleware).forRoutes({
      path: "/account/enrollment",
      method: RequestMethod.PATCH,
    });

    const totpAccount = [
      {
        path: "/account/create",
        method: RequestMethod.POST,
      },
      {
        path: "/account/enrollment",
        method: RequestMethod.PATCH,
      },
      {
        path: "/account/:key",
        method: RequestMethod.DELETE,
      },
      {
        path: "/account/update-account/:username",
        method: RequestMethod.PATCH,
      },
    ];

    const totpIdentityProvider = [
      {
        path: "/identity-provider/create",
        method: RequestMethod.POST,
      },
      {
        path: "/identity-provider/:id",
        method: RequestMethod.PATCH,
      },
      {
        path: "/identity-provider/:id",
        method: RequestMethod.DELETE,
      },
    ];

    const totpServiceProvider = [
      {
        path: "/service-provider/update/:id/secret",
        method: RequestMethod.PATCH,
      },
      {
        path: "/service-provider/update/:id/previous-secret",
        method: RequestMethod.DELETE,
      },
      {
        path: "/service-provider/create",
        method: RequestMethod.POST,
      },
      {
        path: "/service-provider/delete",
        method: RequestMethod.POST,
      },
      {
        path: "/service-provider/:id",
        method: RequestMethod.PATCH,
      },
      {
        path: "/service-provider/:key",
        method: RequestMethod.DELETE,
      },
    ];

    const totpFederationUser = [
      { path: "/federation-user/:id/activate", method: RequestMethod.PATCH },
      { path: "/federation-user/:id/deactivate", method: RequestMethod.PATCH },
    ];

    const totpRoutes: RouteInfo[] = [
      ...totpAccount,
      ...totpIdentityProvider,
      ...totpServiceProvider,
      ...totpFederationUser,
      {
        path: "/configuration/indisponibilite",
        method: RequestMethod.POST,
      },
      { path: "/login", method: RequestMethod.POST },
      {
        path: "/notification/create",
        method: RequestMethod.POST,
      },
      {
        path: "/notification/:id",
        method: RequestMethod.PATCH,
      },
    ];

    consumer.apply(TotpMiddleware).forRoutes(...totpRoutes);
  }
}
