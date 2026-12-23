import { ConfigService } from "#libs/config";
import { HttpExceptionFilter } from "#libs/exceptions";
import { LoggerService } from "#libs/logger";
import { OidcProviderService } from "#libs/oidc-provider";
import { OidcProviderSessionNotFoundExceptionFilter } from "#libs/oidc-provider/filters/oidc-provider-session-not-found-exception.filter";
import { SessionService } from "#libs/session";
import {
  ArgumentsHost,
  Catch,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";
import { errors } from "oidc-provider";
import { AppConfig } from "../dto";
import { Routes } from "../enums";
import { InvalidSessionException } from "../exceptions/invalid-session.exception";
import SessionNotFound = errors.SessionNotFound;

@Catch(InvalidSessionException)
@Injectable()
export class InvalidSessionExceptionFilter extends HttpExceptionFilter {
  constructor(
    protected readonly config: ConfigService,
    protected readonly session: SessionService,
    protected readonly logger: LoggerService,
    protected readonly oidcProvider: OidcProviderService,
  ) {
    super(config, session, logger);
  }

  async catch(exception: InvalidSessionException, host: ArgumentsHost) {
    this.logger.info({
      code: "invalid-session-exception",
      message: exception?.message,
    });

    const req = host.switchToHttp().getRequest();
    const res = host.switchToHttp().getResponse();
    // We clear our session _before_ calling `getInteraction`,
    // so that if `getInteraction` throws a SessionNotFound error
    // (the `oidc-provider` has lost its own independent session),
    // our session will have been cleared already.
    this.session.clear();

    try {
      // A "quick response" fix to a bug resulting in an infinite redirect loop
      await this.session.commit();

      // Restart the oidc-provider interaction
      // (which may fail if it also has lost its session)
      const { uid: interactionId } = await this.oidcProvider.getInteraction(
        req,
        res,
      );

      const { urlPrefix } = this.config.get<AppConfig>("App");
      const url = `${urlPrefix}${Routes.INTERACTION.replace(
        ":uid",
        interactionId,
      )}`;

      return res.redirect(url);
    } catch (error) {
      if (error instanceof SessionNotFound) {
        return new OidcProviderSessionNotFoundExceptionFilter(
          this.logger,
        ).catch(error, host);
      }

      const wrapped = new InternalServerErrorException(error);

      super.catch(wrapped, host);
    }
  }
}
