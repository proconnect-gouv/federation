import { LoggerService } from "#libs/logger";
import { ExtendedInteraction } from "#libs/oidc-acr";
import { RedisService } from "#libs/redis";
import { SessionService } from "#libs/session";
import { UserSession } from "#src";
import { Global, Injectable } from "@nestjs/common";
import { Response } from "express";
import {
  InteractionResults,
  KoaContextWithOIDC,
  Provider,
} from "oidc-provider";
import {
  OidcProviderEvents,
  OidcProviderMiddlewarePattern,
  OidcProviderMiddlewareStep,
  OidcProviderRoutes,
} from "./enums";
import { OidcProviderInitialisationException } from "./exceptions";
import {
  OidcProviderClientSecretService,
  OidcProviderConfigService,
  OidcProviderGrantIdentityService,
} from "./services";

export const COOKIES = ["_session", "_interaction", "_interaction_resume"];

/**
 * Make service global in order to ease retrieval and override from other libraries.
 * It is unlikely we will need multiple instances of this module any time.
 */
@Global()
@Injectable()
export class OidcProviderService {
  private ProviderProxy = Provider;
  private provider: Provider;
  private callback: ReturnType<Provider["callback"]>;

  constructor(
    readonly logger: LoggerService,
    readonly redis: RedisService,
    private readonly configService: OidcProviderConfigService,
    protected readonly sessionService: SessionService,
    private readonly grantIdentity: OidcProviderGrantIdentityService,
    private readonly clientSecret: OidcProviderClientSecretService,
  ) {}

  /**
   * Wait for nest to load its own route before binding oidc-provider routes
   * @see https://docs.nestjs.com/faq/http-adapter
   * @see https://docs.nestjs.com/fundamentals/lifecycle-events
   */
  onModuleInit() {
    const { issuer, configuration } = this.configService.getConfig(this);

    try {
      this.provider = new this.ProviderProxy(issuer, configuration);
      this.provider.proxy = true;
      this.callback = this.provider.callback();
    } catch {
      throw new OidcProviderInitialisationException();
    }

    this.clientSecret.acceptPreviousClientSecret(this.provider);
    this.addLogListenerOnProviderEvents();
  }

  private addLogListenerOnProviderEvents() {
    const oidcProviderErrorEvents = OidcProviderEvents.filter((event) =>
      event.endsWith(".error"),
    );

    oidcProviderErrorEvents.forEach((event) => {
      /* istanbul ignore next */

      this.provider.on(event, (_any, err) => {
        if (
          [
            "invalid_client",
            "invalid_redirect_uri",
            "invalid_client_metadata",
          ].includes(err?.error)
        ) {
          // we do not want to log these errors as they are already logged in the renderError function
          return;
        }

        this.logger.error({
          code: `oidc-provider-error:${err?.error}`,
          event,
          originalError: err,
        });
      });
    });

    /* istanbul ignore next */
    this.provider.on("interaction.saved", (interaction) => {
      const { params, jti } = interaction;

      this.logger.info({
        code: `oidc-provider-info:interaction.saved`,
        interaction: {
          params: { ...params, nonce: "[OBFUSCATED]", state: "[OBFUSCATED]" },
          id: jti,
        },
      });
    });
  }

  /**
   * Getter for external override module
   *
   * @warning Will return `undefined` before onModuleInit() is ran
   */
  getProvider(): Provider {
    return this.provider;
  }

  getCallback(): ReturnType<Provider["callback"]> {
    return this.callback;
  }

  async getInteraction(req, res): Promise<ExtendedInteraction> {
    const interactionDetails = await this.provider.interactionDetails(req, res);

    return interactionDetails as ExtendedInteraction;
  }

  async finishInteraction(
    req: any,
    res: any,
    {
      amr,
      acr,
    }: {
      amr: InteractionResults["login"]["amr"];
      acr: InteractionResults["login"]["acr"];
    },
  ) {
    const { spIdentity, authTime } =
      this.sessionService.get<UserSession>("User");
    const sessionId = this.sessionService.getId();
    const { params } = await this.provider.interactionDetails(req, res);

    // A new grant per interaction, as in oidc-provider's skip_consent recipe:
    // each login keeps its own identity, even when one oidc-provider session
    // serves several logins. oidc-provider's default loadExistingGrant loads
    // it through result.consent.grantId.
    const grant = new this.provider.Grant({
      accountId: spIdentity.sub,
      clientId: params.client_id as string,
    });
    grant.addOIDCScope(params.scope as string);
    if (params.claims) {
      // the raw JSON string, already validated by oidc-provider at /authorize
      const { id_token, userinfo } = JSON.parse(params.claims as string);
      grant.addOIDCClaims([
        ...Object.keys(id_token ?? {}),
        ...Object.keys(userinfo ?? {}),
      ]);
    }
    const grantId = await grant.save();
    // the grant is never extended: its remaining TTL is ttl.Grant
    await this.grantIdentity.save(
      grantId,
      { spIdentity, sessionId },
      grant.remainingTTL,
    );

    // @todo remove in the next release, along with SessionService.setAlias:
    // pods of the previous release still read this alias during the rollout.
    await this.sessionService.setAlias(spIdentity.sub, sessionId);

    const result = {
      login: {
        amr,
        acr,
        accountId: spIdentity.sub,
        // @todo drop the fallback in the next release: sessions opened by pods
        // of the previous release have no authTime.
        ts: authTime ?? Math.floor(Date.now() / 1000),
        remember: false,
      },
      // skip the consent
      consent: { grantId },
    } as InteractionResults;

    return await this.provider.interactionFinished(req, res, result);
  }

  async abortInteraction(
    req: any,
    res: any,
    errorParams: InteractionResults,
    retry: boolean = false,
  ): Promise<void> {
    const result = retry ? {} : errorParams;
    const interactionFinished = await this.provider.interactionFinished(
      req,
      res,
      result,
    );
    return interactionFinished;
  }

  private async runMiddlewareBeforePattern(
    { step, path, pattern, ctx },
    middleware: Function,
  ) {
    // run middleware BEFORE pattern occurs
    if (step === OidcProviderMiddlewareStep.BEFORE && path === pattern) {
      await middleware(ctx);
    }
  }

  private async runMiddlewareAfterPattern(
    { step, route, path, pattern, ctx },
    middleware: Function,
  ) {
    // run middleware AFTER pattern occurred
    if (
      !this.isInError(ctx) &&
      this.shouldRunAfterPattern({ step, route, path, pattern })
    ) {
      await middleware(ctx);
    }
  }

  private shouldRunAfterPattern({ step, route, path, pattern }) {
    return (
      step === OidcProviderMiddlewareStep.AFTER &&
      /**
       * In the post-processing phase, we may also target more specific actions with ctx.oidc.route
       * Though we can still match on the path.
       * @see https://github.com/panva/node-oidc-provider/blob/master/docs/README.md#pre--and-post-middlewares
       *
       * Since there can be no overlap between MiddlewarePatterns and Routes,
       * we can safely use a unique function parameter (`pattern`) and test it against both values.
       */
      (route === pattern || path === pattern)
    );
  }

  private isInError(ctx) {
    return ctx["oidc"]?.isError === true;
  }

  /**
   * @see https://github.com/panva/node-oidc-provider/blob/master/docs/README.md#pre--and-post-middlewares
   */
  registerMiddleware(
    step: OidcProviderMiddlewareStep,
    pattern: OidcProviderMiddlewarePattern | OidcProviderRoutes,
    middleware: Function,
  ): void {
    this.provider.use(async (ctx: KoaContextWithOIDC, next: Function) => {
      // Extract path and oidc.route from ctx
      const { path, oidc: { route = "" } = {} } = ctx;

      await this.runMiddlewareBeforePattern(
        { step, path, pattern, ctx },
        middleware,
      );

      // Let pattern occur
      await next();

      await this.runMiddlewareAfterPattern(
        { step, route, path, pattern, ctx },
        middleware,
      );
    });
  }

  clearCookies(res: Response) {
    COOKIES.forEach((cookieName) => {
      res.clearCookie(cookieName);
    });
  }
}
