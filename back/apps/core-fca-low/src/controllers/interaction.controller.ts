import { AccountFcaService } from "#libs/account-fca";
import { ConfigService } from "#libs/config";
import { CsrfService } from "#libs/csrf";
import { EmailVerificationService } from "#libs/email-verification";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService, TrackedEvent } from "#libs/logger";
import { NotificationsService } from "#libs/notifications";
import { OidcAcrService } from "#libs/oidc-acr";
import { OidcProviderService } from "#libs/oidc-provider";
import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import { type ISessionService } from "#libs/session";
import { InteractionErrorQuery } from "#src/dto/interaction_error_query.dto";
import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  Res,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { type Request, type Response } from "express";
import { isEmpty } from "lodash";
import { UserSessionDecorator } from "../decorators";
import {
  ActiveUserSessionDto,
  AfterGetOidcCallbackSessionDto,
  AppConfig,
  Interaction,
  InteractionParamsDto,
  UserSession,
} from "../dto";
import { Routes } from "../enums";
import {
  AgentAccountBlockedException,
  AgentNotFromPublicServiceException,
} from "../exceptions";
import { CoreFcaControllerService, CoreFcaService } from "../services";

@Controller()
export class InteractionController {
  constructor(
    private readonly accountService: AccountFcaService,
    private readonly coreFcaService: CoreFcaService,
    private readonly oidcProvider: OidcProviderService,
    private readonly oidcAcr: OidcAcrService,
    private readonly identityProvider: IdentityProviderAdapterMongoService,
    private readonly serviceProvider: ServiceProviderAdapterMongoService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly coreFcaControllerService: CoreFcaControllerService,
    private readonly csrfService: CsrfService,
    private readonly logger: LoggerService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  @Get(Routes.DEFAULT)
  @Header("cache-control", "no-store")
  getDefault(@Res() res) {
    const { defaultRedirectUri } = this.config.get<AppConfig>("App");
    res.redirect(301, defaultRedirectUri);
  }

  @Get(Routes.INTERACTION)
  @Header("cache-control", "no-store")
  @UsePipes(new ValidationPipe({ whitelist: true }))
  async getInteraction(
    @Req() req: Request,
    @Res() res: Response,
    @Query() query: InteractionParamsDto,
    @Param() _params: Interaction,
    @UserSessionDecorator()
    userSession: ISessionService<UserSession>,
  ): Promise<void> {
    const interaction = await this.oidcProvider.getInteraction(req, res);

    const {
      uid: interactionId,
      params: {
        client_id: spId,
        state: spState,
        idp_hint: idpHint,
        login_hint: spLoginHint,
        siret_hint: spSiretHint,
        max_age: maxAge,
      },
    } = interaction;

    const activeUserSession = plainToInstance(
      ActiveUserSessionDto,
      userSession.get(),
    );
    const activeSessionValidationErrors = await validate(activeUserSession);
    const isUserConnectedAlready = isEmpty(activeSessionValidationErrors);

    const isSessionOpenedWithHintedLogin =
      !spLoginHint || userSession.get("idpIdentity")?.email === spLoginHint;

    const hintedIdp = await this.identityProvider.getById(idpHint);
    if (idpHint && isEmpty(hintedIdp)) {
      return await this.oidcProvider.abortInteraction(req, res, {
        error: "idp_hint_not_found",
        error_description: "provided idp_hint could not be found",
      });
    }
    const isSessionOpenedWithHintedIdp =
      !idpHint || userSession.get("idpId") === hintedIdp.uid;

    const { acrClaims } =
      this.oidcAcr.getFilteredAcrParamsFromInteraction(interaction);
    const spEssentialAcr =
      acrClaims?.value || acrClaims?.values?.join(" ") || undefined;

    const isEssentialAcrSatisfied = this.oidcAcr.isEssentialAcrSatisfied(
      interaction,
      activeUserSession,
    );

    // oidc-provider asks for a login on every /authorize, as its session is
    // reset each time, so max_age must be checked against our own session.
    const authTime = userSession.get("authTime");
    const isMaxAgeSatisfied =
      maxAge === undefined ||
      (authTime !== undefined &&
        Math.floor(Date.now() / 1000) - authTime <= Number(maxAge));

    const canReuseActiveSession =
      isUserConnectedAlready &&
      // A session shared through a cross-device authentication request is
      // only valid for the service provider it was requested for
      !activeUserSession.isCrossDeviceAuthenticated &&
      isSessionOpenedWithHintedIdp &&
      isEssentialAcrSatisfied &&
      isSessionOpenedWithHintedLogin &&
      isMaxAgeSatisfied;

    const { name: spName } = await this.serviceProvider.getById(spId);

    if (!canReuseActiveSession) {
      userSession.clear();
    }
    userSession.set({
      spLoginHint,
      spSiretHint,
      interactionId,
      spEssentialAcr,
      spId,
      spName,
      spState,
      reusesActiveSession: canReuseActiveSession,
    });
    await userSession.commit();

    this.logger.track(TrackedEvent.FC_AUTHORIZE_INITIATED);

    if (canReuseActiveSession) {
      this.logger.track(TrackedEvent.FC_SSO_INITIATED);

      const { urlPrefix } = this.config.get<AppConfig>("App");
      const url = `${urlPrefix}${Routes.INTERACTION_VERIFY.replace(
        ":uid",
        interactionId,
      )}`;

      return res.redirect(url);
    }

    if (idpHint) {
      this.logger.track(TrackedEvent.FC_REDIRECTED_TO_HINTED_IDP);

      userSession.set({ idpLoginHint: spLoginHint });
      await userSession.commit();

      return this.coreFcaControllerService.redirectToIdpWithIdpId(
        req,
        res,
        idpHint,
      );
    }

    const isEmailInvalid = query.error === "invalid_email";

    if (spLoginHint && !isEmailInvalid) {
      this.logger.track(TrackedEvent.FC_REDIRECTED_TO_HINTED_LOGIN);

      return this.coreFcaControllerService.redirectToIdpWithEmail(
        req,
        res,
        spLoginHint,
        false,
      );
    }

    this.logger.track(TrackedEvent.FC_SHOWED_IDP_CHOICE);

    const notification = await this.notifications.getNotificationToDisplay();
    const {
      defaultEmailRenater,
      displayTestEnvWarning,
      displayMaintenanceNotice,
      maintenanceNoticeDatetime,
      maintenanceNoticeDuration,
    } = this.config.get<AppConfig>("App");

    const csrfToken = this.csrfService.getOrCreate();

    res.render("interaction", {
      csrfToken,
      defaultEmailRenater,
      notificationMessage: notification?.message,
      spName,
      isEmailInvalid,
      emailSuggestion: query.email_suggestion,
      loginHint: query.user_email,
      displayTestEnvWarning,
      displayMaintenanceNotice,
      maintenanceNoticeDatetime,
      maintenanceNoticeDuration,
    });
  }

  @Get(Routes.INTERACTION_VERIFY)
  @Header("cache-control", "no-store")
  @UsePipes(new ValidationPipe({ whitelist: true }))
  async getVerify(
    @Req() req: Request,
    @Res() res: Response,
    @Param() _params: Interaction,
    @UserSessionDecorator(AfterGetOidcCallbackSessionDto)
    userSessionService: ISessionService<AfterGetOidcCallbackSessionDto>,
  ) {
    // Our session and the oidc-provider interaction are tracked by two
    // independent cookies. Make sure the session we are about to rely on
    // was built for the interaction oidc-provider is about to finish,
    // otherwise a session built for a service provider A could be used
    // to complete an interaction for a service provider B.
    const { uid: currentInteractionId } =
      await this.oidcProvider.getInteraction(req, res);
    const { interactionId: sessionInteractionId } = userSessionService.get();

    if (currentInteractionId !== sessionInteractionId) {
      this.logger.warn({
        code: "session_interaction_mismatch",
        currentInteractionId,
        sessionInteractionId,
      });

      // Restart the current interaction: the session is either reused for
      // the right service provider (SSO) or cleared.
      const { urlPrefix } = this.config.get<AppConfig>("App");
      const url = `${urlPrefix}${Routes.INTERACTION.replace(
        ":uid",
        currentInteractionId,
      )}`;
      return res.redirect(url);
    }

    const {
      idpAmr,
      idpAcr,
      idpId,
      spIdentity: { sub, email, roles, siret, organization_label },
      interactionId,
      isSilentAuthentication,
      spEssentialAcr,
      spId,
      isEmailVerifiedByPcf,
      isCrossDeviceAuthenticated,
    } = userSessionService.get();

    const account = await this.accountService.getAccountBySub(sub);
    if (!account || !account.active) {
      throw new AgentAccountBlockedException();
    }

    this.coreFcaService.ensureEmailIsAuthorizedForSp(spId, email);

    const isIdpActive = await this.identityProvider.isActiveById(idpId);
    if (!isIdpActive) {
      if (isSilentAuthentication) {
        return await this.oidcProvider.abortInteraction(req, res, {
          error: "login_required",
          error_description: "end-user authentication is required",
        });
      }

      const { urlPrefix } = this.config.get<AppConfig>("App");

      this.logger.track(TrackedEvent.FC_IDP_DISABLED);

      const url = `${urlPrefix}${Routes.INTERACTION.replace(
        ":uid",
        interactionId,
      )}`;
      return res.redirect(url);
    }

    const { type: spType } = await this.serviceProvider.getById(spId);
    const isRoleAgentPublic = roles.includes("agent_public");
    const doesNotAcceptPrivateSectorEmployees = spType === "public";

    if (!isRoleAgentPublic && doesNotAcceptPrivateSectorEmployees) {
      throw new AgentNotFromPublicServiceException(
        `The user's roles are: [${roles.join(", ")}]; the user is linked to the non-public organization: ${organization_label} (SIRET: ${siret})`,
      );
    }

    const interactionAcr = this.oidcAcr.getInteractionAcr({
      idpAcr,
      spEssentialAcr,
      isEmailVerifiedByPcf,
      idpAmr,
      isCrossDeviceAuthenticated,
    });

    if (!interactionAcr) {
      const isOtpEmailEnabled = this.emailVerification.getIsOtpEmailEnabled();
      const canAcrBeSatisfiedByPcf = this.oidcAcr.computeCanAcrBeSatisfiedByPcf(
        {
          spEssentialAcr,
          idpAmr,
          isOtpEmailEnabled,
        },
      );
      if (canAcrBeSatisfiedByPcf) {
        const { urlPrefix } = this.config.get<AppConfig>("App");
        const url = `${urlPrefix}${Routes.VERIFY_EMAIL}`;

        return res.redirect(url);
      }
      return await this.oidcProvider.abortInteraction(req, res, {
        error: "access_denied",
        error_description: "requested ACRs could not be satisfied",
      });
    }

    const interactionAmr = this.oidcAcr.getInteractionAmr({
      idpAmr,
      isEmailVerifiedByPcf,
      isCrossDeviceAuthenticated,
    });

    const session: UserSession = {
      interactionAmr,
      interactionAcr,
    };
    userSessionService.set(session);

    this.logger.track(TrackedEvent.FC_VERIFIED);

    return this.oidcProvider.finishInteraction(req, res, {
      amr: interactionAmr,
      acr: interactionAcr,
    });
  }

  @Get(Routes.INTERACTION_ERROR)
  @Header("cache-control", "no-store")
  @UsePipes(new ValidationPipe({ whitelist: true }))
  async getError(
    @Req() req: Request,
    @Res() res: Response,
    @Param() _params: Interaction,
    @Query() query: InteractionErrorQuery,
  ) {
    const { error, error_description } = query;

    return await this.oidcProvider.abortInteraction(req, res, {
      error: error || "server_error",
      error_description: error_description || "An unexpected error occurred",
    });
  }
}
