import { AllClientMetadata } from "oidc-provider";

export interface CustomClientMetadata extends AllClientMetadata {
  active: boolean;
  name: string;
  isXdaEnabled: boolean;
  previous_client_secret?: string;
  previous_client_secret_expires_at?: Date;
}

/**
 * Alias and export interface provided by `node-oidc-provider` from our module,
 * so that we do not expose our dependency to `node-oidc-provider`.
 */
export type ServiceProviderMetadata = CustomClientMetadata;

export interface IServiceProviderAdapter {
  getList(refreshCache?: boolean): Promise<ServiceProviderMetadata[]>;
  getById(id: string): Promise<ServiceProviderMetadata>;
}
