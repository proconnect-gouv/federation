import { AccountFcaService } from "#libs/account-fca";
import { ConfigService } from "#libs/config";
import { CsrfService } from "#libs/csrf";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import { NotificationsService } from "#libs/notifications";
import { OidcAcrService } from "#libs/oidc-acr";
import { OidcProviderService } from "#libs/oidc-provider";
import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import { ISessionService, SessionService } from "#libs/session";
import { getLoggerMock } from "#mocks/logger";
import { Test, TestingModule } from "@nestjs/testing";
import { validate } from "class-validator";
import { Request, Response } from "express";

// --- Mocks for external dependencies ---
import { EmailVerificationService } from "#libs/email-verification";
import { AfterGetOidcCallbackSessionDto, UserSession } from "../dto";
import {
  AgentAccountBlockedException,
  AgentNotFromPublicServiceException,
} from "../exceptions";
import { CoreFcaControllerService, CoreFcaService } from "../services";
import { InteractionController } from "./interaction.controller";

jest.mock("uuid", () => ({
  v4: jest.fn(() => "uuid-mock"),
}));

jest.mock("class-validator", () => ({
  ...jest.requireActual("class-validator"),
  validate: jest.fn(),
}));

describe("InteractionController", () => {
  let controller: InteractionController;

  // Mocks for all dependencies injected in the constructor:
  let oidcProviderMock: any;
  let identityProviderMock: any;
  let oidcAcrMock: any;
  let serviceProviderMock: any;
  let configServiceMock: any;
  let notificationsMock: any;
  let sessionServiceMock: any; // for Csrf only
  let emailVerificationMock: any;
  let coreFcaControllerMock: any;
  let csrfServiceMock: any;
  let loggerMock: any;
  let accountFcaMock: any;
  let coreFcaMock: any;

  beforeEach(async () => {
    oidcProviderMock = {
      getInteraction: jest.fn(),
      finishInteraction: jest.fn(),
      abortInteraction: jest.fn(),
    };
    identityProviderMock = {
      getById: jest.fn(),
      isActiveById: jest.fn(),
    };
    oidcAcrMock = {
      getFilteredAcrParamsFromInteraction: jest.fn(),
      getInteractionAcr: jest.fn(),
      getInteractionAmr: jest.fn(),
      areThereEssentialAcrRequested: jest.fn(),
      isEssentialAcrSatisfied: jest.fn(),
      computeCanAcrBeSatisfiedByPcf: jest.fn(),
    };
    serviceProviderMock = {
      getById: jest.fn(),
    };
    configServiceMock = {
      get: jest.fn(),
    };
    notificationsMock = {
      getNotificationToDisplay: jest.fn(),
    };
    sessionServiceMock = {
      set: jest.fn(), // used by Csrf part
    };
    coreFcaControllerMock = {
      redirectToIdpWithEmail: jest.fn(),
      redirectToIdpWithIdpId: jest.fn(),
    };
    emailVerificationMock = {
      getIsOtpEmailEnabled: jest.fn(),
    };
    csrfServiceMock = {
      getOrCreate: jest.fn(),
    };
    accountFcaMock = {
      getAccountBySub: jest.fn(),
    };
    loggerMock = getLoggerMock();
    coreFcaMock = {
      ensureEmailIsAuthorizedForSp: jest.fn(),
    };

    // Create the testing module
    const module: TestingModule = await Test.createTestingModule({
      controllers: [InteractionController],
      providers: [
        AccountFcaService,
        CoreFcaService,
        OidcProviderService,
        IdentityProviderAdapterMongoService,
        ServiceProviderAdapterMongoService,
        ConfigService,
        CoreFcaControllerService,
        CsrfService,
        OidcAcrService,
        SessionService,
        NotificationsService,
        LoggerService,
        EmailVerificationService,
      ],
    })
      .overrideProvider(AccountFcaService)
      .useValue(accountFcaMock)
      .overrideProvider(CoreFcaService)
      .useValue(coreFcaMock)
      .overrideProvider(OidcProviderService)
      .useValue(oidcProviderMock)
      .overrideProvider(OidcAcrService)
      .useValue(oidcAcrMock)
      .overrideProvider(IdentityProviderAdapterMongoService)
      .useValue(identityProviderMock)
      .overrideProvider(CoreFcaControllerService)
      .useValue(coreFcaControllerMock)
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .overrideProvider(CsrfService)
      .useValue(csrfServiceMock)
      .overrideProvider(ServiceProviderAdapterMongoService)
      .useValue(serviceProviderMock)
      .overrideProvider(SessionService)
      .useValue(sessionServiceMock)
      .overrideProvider(NotificationsService)
      .useValue(notificationsMock)
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .overrideProvider(EmailVerificationService)
      .useValue(emailVerificationMock)
      .compile();

    controller = module.get<InteractionController>(InteractionController);
    jest.clearAllMocks();
    (validate as jest.Mock).mockReset();
  });

  describe("getDefault()", () => {
    it("should redirect to the configured defaultRedirectUri", () => {
      const res: Partial<Response> = { redirect: jest.fn() };
      configServiceMock.get.mockReturnValue({
        defaultRedirectUri: "http://default-uri",
      });

      controller.getDefault(res as Response);

      expect(configServiceMock.get).toHaveBeenCalledWith("App");
      expect(res.redirect).toHaveBeenCalledWith(301, "http://default-uri");
    });
  });

  describe("getInteraction()", () => {
    beforeEach(() => {
      serviceProviderMock.getById.mockResolvedValue({ name: "spName" });
      oidcAcrMock.getFilteredAcrParamsFromInteraction.mockReturnValue({
        acr_values: "high",
      });
      configServiceMock.get.mockReturnValue({ urlPrefix: "/prefix" });
    });

    it("should clear user session if there is no active session", async () => {
      const req = { query: {} } as Request;
      const res = { render: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({}),
        clear: jest.fn(),
        set: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      const interaction = {
        uid: "interaction123",
        params: { client_id: "sp123", login_hint: "hint@example.com" },
      };
      oidcProviderMock.getInteraction.mockResolvedValue(interaction);
      (validate as jest.Mock).mockReturnValue([
        new Error("not a valid session"),
      ]);

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(userSessionService.clear).toHaveBeenCalled();
    });

    it("should clear user session if login_hint is different from the email in the current session", async () => {
      const req = { query: {} } as Request;
      const res = { render: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockImplementation((key) => {
          if (key) {
            if (key === "idpIdentity") {
              return { email: "current@example.com" };
            }
            return undefined;
          }
          return {
            interactionId: "interaction123",
            idpIdentity: { email: "current@example.com" },
          };
        }),
        clear: jest.fn(),
        set: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: { client_id: "sp123", login_hint: "different@example.com" },
      });
      (validate as jest.Mock).mockReturnValue([]);

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(userSessionService.clear).toHaveBeenCalled();
    });

    it("should redirect to INTERACTION_VERIFY when session is reused", async () => {
      const req = { query: {} } as Request;
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({ interactionId: "interaction123" }),
        duplicate: jest.fn(),
        set: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: { client_id: "sp123" },
      });
      oidcAcrMock.isEssentialAcrSatisfied.mockReturnValue(true);

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(res.redirect).toHaveBeenCalledWith(
        "/prefix/interaction/interaction123/verify",
      );
    });

    describe("with max_age", () => {
      const now = 1_700_000_000;
      const req = { query: {} } as Request;
      let res: Response;
      let userSessionService: ISessionService<UserSession>;

      const givenAuthTime = (authTime: number | undefined) => {
        const session = { interactionId: "interaction123", authTime };
        userSessionService = {
          get: jest.fn((key?: string) => (key ? session[key] : session)),
          duplicate: jest.fn(),
          set: jest.fn(),
          clear: jest.fn(),
          commit: jest.fn(),
        } as unknown as ISessionService<UserSession>;
      };

      let dateNowSpy: jest.SpyInstance;

      beforeEach(() => {
        dateNowSpy = jest.spyOn(Date, "now").mockReturnValue(now * 1000);
        res = { redirect: jest.fn(), render: jest.fn() } as unknown as Response;
        oidcProviderMock.getInteraction.mockResolvedValue({
          uid: "interaction123",
          params: { client_id: "sp123", max_age: "60" },
        });
        oidcAcrMock.isEssentialAcrSatisfied.mockReturnValue(true);
      });

      afterEach(() => {
        dateNowSpy.mockRestore();
      });

      it("should reuse the session when the authentication is recent enough", async () => {
        givenAuthTime(now - 60);

        await controller.getInteraction(
          req,
          res,
          {},
          {} as any,
          userSessionService,
        );

        expect(userSessionService.clear).not.toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledWith(
          "/prefix/interaction/interaction123/verify",
        );
      });

      it("should not reuse the session when the authentication is too old", async () => {
        givenAuthTime(now - 61);

        await controller.getInteraction(
          req,
          res,
          {},
          {} as any,
          userSessionService,
        );

        expect(userSessionService.clear).toHaveBeenCalled();
        expect(userSessionService.set).toHaveBeenCalledWith(
          expect.objectContaining({ reusesActiveSession: false }),
        );
      });

      it("should not reuse the session when the authentication time is unknown", async () => {
        givenAuthTime(undefined);

        await controller.getInteraction(
          req,
          res,
          {},
          {} as any,
          userSessionService,
        );

        expect(userSessionService.clear).toHaveBeenCalled();
      });
    });

    it("should not reuse a session shared through a cross-device authentication request", async () => {
      const req = { query: {} } as Request;
      const res = {
        redirect: jest.fn(),
        render: jest.fn(),
      } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          interactionId: "interaction123",
          isCrossDeviceAuthenticated: true,
        }),
        clear: jest.fn(),
        set: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: { client_id: "sp123" },
      });
      (validate as jest.Mock).mockReturnValue([]);
      oidcAcrMock.isEssentialAcrSatisfied.mockReturnValue(true);

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(oidcAcrMock.isEssentialAcrSatisfied).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ isCrossDeviceAuthenticated: true }),
      );
      expect(userSessionService.clear).toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalledWith(
        "/prefix/interaction/interaction123/verify",
      );
    });

    it("should call redirectToIdpWithIdpId when a valid IdP hint exists", async () => {
      const req = { sessionId: "session1" } as unknown as Request;
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({}),
        duplicate: jest.fn(),
        set: jest.fn(),
        clear: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: { client_id: "sp123", idp_hint: "idp123" },
      });
      identityProviderMock.getById.mockResolvedValue({ id: "idp123" });

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(identityProviderMock.getById).toHaveBeenCalledWith("idp123");
      expect(coreFcaControllerMock.redirectToIdpWithIdpId).toHaveBeenCalledWith(
        req,
        res,
        "idp123",
      );
    });

    it("should forward login_hint to the hinted IdP when both idp_hint and login_hint are provided", async () => {
      const req = { sessionId: "session1" } as unknown as Request;
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({}),
        set: jest.fn(),
        clear: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: {
          client_id: "sp123",
          idp_hint: "idp123",
          login_hint: "hint@example.com",
        },
      });
      identityProviderMock.getById.mockResolvedValue({ id: "idp123" });

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(userSessionService.set).toHaveBeenCalledWith({
        idpLoginHint: "hint@example.com",
      });
      expect(coreFcaControllerMock.redirectToIdpWithIdpId).toHaveBeenCalledWith(
        req,
        res,
        "idp123",
      );
    });

    it("should call abort interaction for invalid IdP hints", async () => {
      const req = { query: {} } as Request;
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn(),
        duplicate: jest.fn(),
        set: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: { client_id: "sp123", idp_hint: "unknown-idp" },
      });
      identityProviderMock.getById.mockResolvedValue(null);

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(oidcProviderMock.abortInteraction).toHaveBeenCalled();
    });

    it("should call redirectToIdpWithEmail when login_hint is provided", async () => {
      const req = { sessionId: "session1" } as unknown as Request;
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({}),
        duplicate: jest.fn(),
        set: jest.fn(),
        clear: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: { client_id: "sp123", login_hint: "login123" },
      });
      identityProviderMock.getById.mockResolvedValue({ id: "idp123" });

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(coreFcaControllerMock.redirectToIdpWithEmail).toHaveBeenCalledWith(
        req,
        res,
        "login123",
        false,
      );
    });

    it("should render the interaction page if no hints are provided", async () => {
      const req = { query: {} } as Request;
      const res = { render: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({}),
        set: jest.fn(),
        clear: jest.fn(),
        commit: jest.fn(),
      } as unknown as ISessionService<UserSession>;
      notificationsMock.getNotificationToDisplay.mockResolvedValue({
        message: "notification",
      });
      configServiceMock.get.mockReturnValue({
        defaultEmailRenater: "email",
        maintenanceNoticeDatetime: "date annoncée",
        maintenanceNoticeDuration: "durée annoncée",
      });
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
        params: { client_id: "sp123" },
      });
      csrfServiceMock.getOrCreate.mockReturnValue("csrfToken");
      (validate as jest.Mock).mockReturnValue([
        new Error("not a valid session"),
      ]);

      await controller.getInteraction(
        req,
        res as Response,
        {},
        {} as any,
        userSessionService,
      );

      expect(res.render).toHaveBeenCalledWith("interaction", {
        csrfToken: "csrfToken",
        defaultEmailRenater: "email",
        notificationMessage: "notification",
        isEmailInvalid: false,
        spName: "spName",
        maintenanceNoticeDatetime: "date annoncée",
        maintenanceNoticeDuration: "durée annoncée",
      });
    });
  });

  describe("getVerify()", () => {
    beforeEach(() => {
      accountFcaMock.getAccountBySub.mockResolvedValue({ active: true });
      configServiceMock.get.mockReturnValue({ urlPrefix: "/prefix" });
      oidcProviderMock.getInteraction.mockResolvedValue({
        uid: "interaction123",
      });
    });
    it("should successfully complete the interaction when the IdP is active and conditions are satisfied", async () => {
      const req = { sessionId: "session1" } as unknown as Request;
      const res: Partial<Response> = { redirect: jest.fn() };
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          spIdentity: { sub: "user1", roles: ["agent_public"] },
          interactionId: "interaction123",
          idpAcr: "high",
          spEssentialAcr: "high",
          spId: "sp123",
          idpId: "idp123",
          idpIdentity: { sub: "user1", extraClaims: "extra" },
        }),
        set: jest.fn(),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;
      const interactionAcr = "high";

      identityProviderMock.isActiveById.mockResolvedValue(true);
      serviceProviderMock.getById.mockResolvedValue({ type: "private" });
      oidcAcrMock.getInteractionAcr.mockReturnValue(interactionAcr);
      oidcProviderMock.finishInteraction.mockResolvedValue(undefined);
      configServiceMock.get.mockReturnValueOnce({
        configuration: { claims: ["sub"] },
      });

      await controller.getVerify(
        req,
        res as Response,
        {} as any,
        userSessionService,
      );

      expect(oidcAcrMock.getInteractionAcr).toHaveBeenCalledWith({
        idpAcr: "high",
        spEssentialAcr: "high",
      });
      expect(userSessionService.set).toHaveBeenCalledWith({
        interactionAcr,
      });
      expect(oidcProviderMock.finishInteraction).toHaveBeenCalledWith(
        req,
        res,
        {
          acr: interactionAcr,
        },
      );
    });

    it("should compute the acr and the amr of a cross-device authenticated session", async () => {
      const req = {} as Request;
      const res: Partial<Response> = { redirect: jest.fn() };
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          spIdentity: { sub: "user1", roles: ["agent_public"] },
          interactionId: "interaction123",
          idpAcr: "eidas1",
          idpAmr: ["pwd"],
          spId: "sp123",
          idpId: "idp123",
          isEmailVerifiedByPcf: true,
          isCrossDeviceAuthenticated: true,
        }),
        set: jest.fn(),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;
      identityProviderMock.isActiveById.mockResolvedValue(true);
      serviceProviderMock.getById.mockResolvedValue({ type: "private" });
      oidcAcrMock.getInteractionAcr.mockReturnValue("eidas1");

      await controller.getVerify(
        req,
        res as Response,
        {} as any,
        userSessionService,
      );

      expect(oidcAcrMock.getInteractionAcr).toHaveBeenCalledWith({
        idpAcr: "eidas1",
        idpAmr: ["pwd"],
        isEmailVerifiedByPcf: true,
        isCrossDeviceAuthenticated: true,
      });
      expect(oidcAcrMock.getInteractionAmr).toHaveBeenCalledWith({
        idpAmr: ["pwd"],
        isEmailVerifiedByPcf: true,
        isCrossDeviceAuthenticated: true,
      });
    });

    it("should call abort interaction when IdP is inactive and in silent authentication mode", async () => {
      const req = { query: {} } as Request;
      const res = {} as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          interactionId: "interaction123",
          spIdentity: { sub: "user1" },
          isSilentAuthentication: true,
          idpId: "idp123",
        }),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;

      identityProviderMock.isActiveById.mockResolvedValue(false);

      await controller.getVerify(req, res, {} as any, userSessionService);

      expect(oidcProviderMock.abortInteraction).toHaveBeenCalled();
    });

    it("should redirect to INTERACTION route when IdP is inactive and not in silent authentication mode", async () => {
      const req = { sessionId: "session1" } as unknown as Request;
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          spIdentity: { sub: "user1" },
          isSilentAuthentication: false,
          interactionId: "interaction123",
          idpId: "idp123",
        }),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;

      identityProviderMock.isActiveById.mockResolvedValue(false);
      configServiceMock.get.mockReturnValueOnce({ urlPrefix: "/prefix" });

      await controller.getVerify(req, res, {} as any, userSessionService);

      expect(res.redirect).toHaveBeenCalledWith(
        "/prefix/interaction/interaction123",
      );
    });

    it("should throw AgentNotFromPublicServiceException for private sector identity not allowed by SP", async () => {
      const req = { query: {} } as Request;
      const res = {} as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          interactionId: "interaction123",
          spIdentity: { sub: "user1", roles: [] },
          spId: "sp123",
          idpId: "idp123",
        }),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;

      identityProviderMock.isActiveById.mockResolvedValue(true);
      serviceProviderMock.getById.mockResolvedValue({ type: "public" });

      await expect(
        controller.getVerify(req, res, {} as any, userSessionService),
      ).rejects.toThrow(AgentNotFromPublicServiceException);
    });

    it("should throw AgentNotFromPublicServiceException for private sector identity not allowed by SP and log error if mismatch", async () => {
      const req = { query: {} } as Request;
      const res = {} as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          interactionId: "interaction123",
          spIdentity: { sub: "user1", roles: [] },
          spId: "sp123",
          idpId: "idp123",
        }),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;

      identityProviderMock.isActiveById.mockResolvedValue(true);
      serviceProviderMock.getById.mockResolvedValue({ type: "public" });

      await expect(
        controller.getVerify(req, res, {} as any, userSessionService),
      ).rejects.toThrow(AgentNotFromPublicServiceException);
    });

    it("should throw AgentAccountBlockedException if the account is inactive", async () => {
      const req = { query: {} } as Request;
      const res = {} as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          interactionId: "interaction123",
          spIdentity: { sub: "user1" },
          spId: "sp123",
          idpId: "idp123",
        }),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;
      accountFcaMock.getAccountBySub.mockResolvedValue({ active: false });

      identityProviderMock.isActiveById.mockResolvedValue(true);
      serviceProviderMock.getById.mockResolvedValue({ type: "public" });

      await expect(
        controller.getVerify(req, res, {} as any, userSessionService),
      ).rejects.toThrow(AgentAccountBlockedException);
    });

    it("should call abort interaction when interactionAcr is not satisfied", async () => {
      const req = { query: {} } as Request;
      const res = {} as Response;
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          interactionId: "interaction123",
          spIdentity: { sub: "user1", roles: ["agent_public"] },
          spEssentialAcr: "high",
          idpAcr: "low",
        }),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;

      identityProviderMock.isActiveById.mockResolvedValue(true);
      serviceProviderMock.getById.mockResolvedValue({ type: "public" });
      oidcAcrMock.getInteractionAcr.mockReturnValue(null);

      await controller.getVerify(req, res, {} as any, userSessionService);

      expect(oidcProviderMock.abortInteraction).toHaveBeenCalled();
    });

    it("should call redirect to email verification if acr satisfiable by Pcf ", async () => {
      const req = { query: {} } as Request;
      const res: Partial<Response> = { redirect: jest.fn() };
      const userSessionService = {
        get: jest.fn().mockReturnValue({
          interactionId: "interaction123",
          spIdentity: { sub: "user1", roles: ["agent_public"] },
          spEssentialAcr: "high",
          idpAcr: "low",
        }),
      } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;

      identityProviderMock.isActiveById.mockResolvedValue(true);
      serviceProviderMock.getById.mockResolvedValue({ type: "public" });
      oidcAcrMock.getInteractionAcr.mockReturnValue(null);
      oidcAcrMock.computeCanAcrBeSatisfiedByPcf.mockReturnValue(true);
      emailVerificationMock.getIsOtpEmailEnabled.mockReturnValue(true);

      await controller.getVerify(
        req,
        res as Response,
        {} as any,
        userSessionService,
      );

      expect(res.redirect).toHaveBeenCalledWith("/prefix/verify-email");
    });

    describe("when the session was built for another interaction", () => {
      // Non-regression: a session obtained through a full authentication on
      // a service provider A (accepting private sector employees) must not be
      // usable to finish an interaction started by a service provider B
      // (public only) while skipping the GET /interaction/:uid step.
      const req = { query: {} } as Request;
      let res: Response;
      let userSessionService: ISessionService<AfterGetOidcCallbackSessionDto>;

      beforeEach(() => {
        res = { redirect: jest.fn() } as unknown as Response;
        userSessionService = {
          get: jest.fn().mockReturnValue({
            spIdentity: { sub: "user1", roles: [] },
            interactionId: "interactionA",
            spId: "spA",
            idpId: "idp123",
          }),
          set: jest.fn(),
        } as unknown as ISessionService<AfterGetOidcCallbackSessionDto>;
        identityProviderMock.isActiveById.mockResolvedValue(true);
        serviceProviderMock.getById.mockImplementation((id: string) =>
          Promise.resolve({ type: id === "spB" ? "public" : "private" }),
        );
        oidcAcrMock.getInteractionAcr.mockReturnValue("eidas1");
      });

      it("should not finish the interaction and restart it when the interaction id differs", async () => {
        oidcProviderMock.getInteraction.mockResolvedValue({
          uid: "interactionB",
        });

        await controller.getVerify(req, res, {} as any, userSessionService);

        expect(oidcProviderMock.finishInteraction).not.toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledWith(
          "/prefix/interaction/interactionB",
        );
      });

      it("should finish the interaction when the session matches the interaction", async () => {
        oidcProviderMock.getInteraction.mockResolvedValue({
          uid: "interactionA",
        });

        await controller.getVerify(req, res, {} as any, userSessionService);

        expect(oidcProviderMock.finishInteraction).toHaveBeenCalled();
        expect(res.redirect).not.toHaveBeenCalled();
      });
    });
  });

  describe("getError()", () => {
    it("should call abortInteraction", async () => {
      const req = {} as Request;
      const res = {} as Response;

      await controller.getError(
        req,
        res,
        {} as any,
        { error: "error", error_description: "error_description" } as any,
      );

      expect(oidcProviderMock.abortInteraction).toHaveBeenCalled();
    });
    it("should call abortInteraction with no error messages", async () => {
      const req = {} as Request;
      const res = {} as Response;

      await controller.getError(req, res, {} as any, {} as any);

      expect(oidcProviderMock.abortInteraction).toHaveBeenCalled();
    });
  });
});
