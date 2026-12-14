import { LoggerService } from "#libs/logger";
import {
  type IServiceProviderAdapter,
  SERVICE_PROVIDER_SERVICE_TOKEN,
} from "#libs/oidc";
import { Inject, Injectable } from "@nestjs/common";
import { createHash, timingSafeEqual } from "node:crypto";
import { Provider } from "oidc-provider";

/**
 * Lets a service provider keep authenticating with its previous client secret
 * until that secret expires, so that a secret rotation has no impact on it.
 *
 * oidc-provider only knows one client secret per client: the only way to
 * accept a second one is to override `Client.prototype.compareClientSecret`,
 * used by every client_secret_basic / client_secret_post authentication
 * (token, introspection and revocation endpoints).
 */
@Injectable()
export class OidcProviderClientSecretService {
  constructor(
    private readonly logger: LoggerService,
    @Inject(SERVICE_PROVIDER_SERVICE_TOKEN)
    private readonly serviceProvider: IServiceProviderAdapter,
  ) {}

  acceptPreviousClientSecret(provider: Provider): void {
    const { prototype } = provider.Client;
    const compareCurrentClientSecret = prototype.compareClientSecret;
    const isPreviousClientSecret = this.isPreviousClientSecret.bind(this);

    prototype.compareClientSecret = async function (actual: string) {
      if (await compareCurrentClientSecret.call(this, actual)) {
        return true;
      }

      return isPreviousClientSecret(this.clientId, actual);
    };
  }

  async isPreviousClientSecret(
    clientId: string,
    actual: string,
  ): Promise<boolean> {
    const serviceProvider = await this.serviceProvider.getById(clientId);
    const {
      previous_client_secret: previousClientSecret,
      previous_client_secret_expires_at: expiresAt,
    } = serviceProvider ?? {};

    if (!previousClientSecret || !expiresAt || expiresAt <= new Date()) {
      return false;
    }

    if (!constantTimeEquals(previousClientSecret, actual)) {
      return false;
    }

    this.logger.info({
      code: "oidc-provider-info:previous-client-secret-used",
      client_id: clientId,
      previous_client_secret_expires_at: expiresAt,
    });

    return true;
  }
}

function constantTimeEquals(expected: string, actual: unknown): boolean {
  if (typeof actual !== "string") {
    return false;
  }

  // hashing gives both buffers the same length, as timingSafeEqual requires
  return timingSafeEqual(sha256(expected), sha256(actual));
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
