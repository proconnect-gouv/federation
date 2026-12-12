import { AccountFcaModule } from "#libs/account-fca";
import { ConfigModule } from "#libs/config";
import { IdentityProviderAdapter } from "#libs/oidc-client";
import { DynamicModule, Module, Type } from "@nestjs/common";
import { EmailValidatorService } from "./services";

@Module({})
export class EmailValidatorModule {
  static register(
    identityProvider: Type<IdentityProviderAdapter>,
    identityProviderModule,
  ): DynamicModule {
    return {
      module: EmailValidatorModule,
      imports: [identityProviderModule, ConfigModule, AccountFcaModule],
      providers: [
        {
          provide: IdentityProviderAdapter,
          useExisting: identityProvider,
        },
        EmailValidatorService,
      ],
      exports: [EmailValidatorService],
    };
  }
}
