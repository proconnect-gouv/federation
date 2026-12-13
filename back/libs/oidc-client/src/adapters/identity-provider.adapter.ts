import { IdentityProviderMetadata } from "#libs/oidc";

export abstract class IdentityProviderAdapter {
  abstract getById(
    id: string,
    refreshCache?: boolean,
  ): Promise<IdentityProviderMetadata>;

  abstract getDomainFromEmail(email: string | undefined): string | undefined;

  abstract getIdpsByEmail(email: string): Promise<IdentityProviderMetadata[]>;

  abstract getList(refreshCache?: boolean): Promise<IdentityProviderMetadata[]>;

  abstract isActiveById(id: string): Promise<boolean>;

  abstract refreshCache(): Promise<void>;
}
