import { ConfigService } from "#libs/config";
import {
  IpGeolocationNotQueryableIpError,
  IpGeolocationService,
} from "#libs/ip-geolocation";
import { LoggerService } from "#libs/logger";
import { MailerService } from "#libs/mailer";
import { RateLimiterService } from "#libs/rate-limiter";
import { getConfigMock } from "#mocks/config";
import { getLoggerMock } from "#mocks/logger";
import { getMailerServiceMock } from "#mocks/mailer";
import { Test, TestingModule } from "@nestjs/testing";
import { RateLimiterRes } from "rate-limiter-flexible";
import { CrossDeviceAuthenticationService } from "./cross-device-authentication.service";
import { RequestStatus } from "./enums";
import { XdaTooManyRequests } from "./exceptions";
import { CrossDeviceAuthenticationRequestRepository } from "./repositories";

describe(CrossDeviceAuthenticationService.name, () => {
  let service: CrossDeviceAuthenticationService;

  const repositoryMock = {
    create: jest.fn(),
    setHasEmailBeenSentSuccessfully: jest.fn(),
    findById: jest.fn(),
    findNotReviewedByEmail: jest.fn(),
    findLatestNotReviewed: jest.fn(),
    startVerification: jest.fn(),
    markEmojisDisplayed: jest.fn(),
    review: jest.fn(),
    consume: jest.fn(),
  };
  const configServiceMock = getConfigMock();
  const loggerMock = getLoggerMock();
  const mailerMock = getMailerServiceMock();
  const ipGeolocationMock = { getLocation: jest.fn() };
  const rateLimiterMock = {
    consume: jest.fn(),
    reward: jest.fn(),
  };
  const emojiAlphabet = [
    { symbol: "🐶", label: "Chien" },
    { symbol: "🐱", label: "Chat" },
    { symbol: "🦊", label: "Renard" },
    { symbol: "🐼", label: "Panda" },
    { symbol: "🍎", label: "Pomme" },
    { symbol: "🍌", label: "Banane" },
  ];
  const emojis = [
    { symbol: "🐱", label: "Chat" },
    { symbol: "🐶", label: "Chien" },
  ];

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();
    configServiceMock.get.mockReturnValue({
      emojiAlphabet,
      emojiCodeLength: 5,
      xdaLink: "https://proconnect.gouv.fr/xda",
    });
    ipGeolocationMock.getLocation.mockResolvedValue({
      city: "Paris",
      country: "France",
    });

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        CrossDeviceAuthenticationService,
        ConfigService,
        {
          provide: CrossDeviceAuthenticationRequestRepository,
          useValue: repositoryMock,
        },
        { provide: LoggerService, useValue: loggerMock },
        { provide: MailerService, useValue: mailerMock },
        { provide: IpGeolocationService, useValue: ipGeolocationMock },
        { provide: RateLimiterService, useValue: rateLimiterMock },
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .compile();

    service = app.get<CrossDeviceAuthenticationService>(
      CrossDeviceAuthenticationService,
    );
  });

  const expectTrackedOnce = (event: string, requestId: string) => {
    expect(loggerMock.track).toHaveBeenCalledTimes(1);
    expect(loggerMock.track).toHaveBeenCalledWith(event, {
      crossDeviceAuthenticationRequestId: requestId,
    });
  };

  describe("findOrCreateRequest", () => {
    const params = {
      ip: "203.0.112.7",
      userAgent: "Mozilla/5.0",
      spName: "My SP",
      email: "User@Example.com",
      interactionId: "interaction-id",
    };

    beforeEach(() => {
      rateLimiterMock.consume.mockResolvedValue({});
    });

    it("should return the latest not reviewed request of the interaction for the lowercased email and the service provider", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(
        "existing-request-id",
      );

      const result = await service.findOrCreateRequest(params);

      expect(repositoryMock.findLatestNotReviewed).toHaveBeenCalledWith({
        spName: "My SP",
        email: "user@example.com",
        interactionId: "interaction-id",
      });
      expect(repositoryMock.create).not.toHaveBeenCalled();
      expect(loggerMock.track).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
      expect(
        repositoryMock.setHasEmailBeenSentSuccessfully,
      ).not.toHaveBeenCalled();
      expect(ipGeolocationMock.getLocation).not.toHaveBeenCalled();
      expect(result).toEqual({ id: "existing-request-id" });
    });

    it("should not count against the rate limits when an existing request is returned", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(
        "existing-request-id",
      );

      await service.findOrCreateRequest(params);

      expect(rateLimiterMock.consume).not.toHaveBeenCalled();
    });

    it("should consume the not reviewed requests limit, then the created requests limit, for the lowercased email before creating a request", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");

      await service.findOrCreateRequest(params);

      expect(rateLimiterMock.consume).toHaveBeenNthCalledWith(
        1,
        "rate-limiter-xda-not-reviewed-requests",
        "user@example.com",
      );
      expect(rateLimiterMock.consume).toHaveBeenNthCalledWith(
        2,
        "rate-limiter-xda-create-request",
        "user@example.com",
      );
      expect(rateLimiterMock.consume.mock.invocationCallOrder[1]).toBeLessThan(
        repositoryMock.create.mock.invocationCallOrder[0],
      );
      expect(rateLimiterMock.reward).not.toHaveBeenCalled();
      expect(repositoryMock.create).toHaveBeenCalledTimes(1);
    });

    it("should throw without consuming the created requests limit when the user has too many not reviewed requests", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      rateLimiterMock.consume.mockRejectedValueOnce(new RateLimiterRes());

      await expect(service.findOrCreateRequest(params)).rejects.toThrow(
        XdaTooManyRequests,
      );

      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "xda-too-many-not-reviewed-requests",
      });
      expect(rateLimiterMock.consume).toHaveBeenCalledTimes(1);
      expect(rateLimiterMock.reward).not.toHaveBeenCalled();
      expect(repositoryMock.create).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
    });

    it("should throw when the user created too many requests recently", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      rateLimiterMock.consume
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new RateLimiterRes());

      await expect(service.findOrCreateRequest(params)).rejects.toThrow(
        XdaTooManyRequests,
      );

      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "xda-too-many-requests-created",
      });
      expect(rateLimiterMock.reward).not.toHaveBeenCalled();
      expect(repositoryMock.create).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
    });

    it("should not create the request when the rate limiter fails", async () => {
      const error = new Error("Redis down");
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      rateLimiterMock.consume.mockRejectedValue(error);

      await expect(service.findOrCreateRequest(params)).rejects.toThrow(
        XdaTooManyRequests,
      );

      expect(repositoryMock.create).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
    });

    it("should store a created request when there is no recent request", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");

      const result = await service.findOrCreateRequest(params);

      expect(result).toEqual({ id: "request-id" });
      expect(repositoryMock.create).toHaveBeenCalledWith({
        emojis: expect.any(Array),
        userAgent: "Mozilla/5.0",
        spName: "My SP",
        email: "user@example.com",
        interactionId: "interaction-id",
        location: "Paris, France",
      });
      expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_CREATED", "request-id");
    });

    it("should send the verification email once the request is created", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");
      mailerMock.sendMail.mockResolvedValue({ messageId: "message-id" });

      await service.findOrCreateRequest(params);

      expect(mailerMock.sendMail).toHaveBeenCalledTimes(1);
      expect(mailerMock.sendMail).toHaveBeenCalledWith({
        to: "User@Example.com",
        subject: "Connexion via un appareil vérifié",
        htmlContent: expect.stringContaining(
          'href="https://proconnect.gouv.fr/xda"',
        ),
      });
      expect(mailerMock.sendMail.mock.calls[0][0].htmlContent).not.toContain(
        "https://https://",
      );
      expect(repositoryMock.create.mock.invocationCallOrder[0]).toBeLessThan(
        mailerMock.sendMail.mock.invocationCallOrder[0],
      );
      expect(
        repositoryMock.setHasEmailBeenSentSuccessfully,
      ).toHaveBeenCalledWith("request-id", true);
    });

    it("should still create the request and log an error when the verification email fails", async () => {
      const error = new Error("SMTP down");
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");
      mailerMock.sendMail.mockRejectedValue(error);

      const result = await service.findOrCreateRequest(params);

      expect(result).toEqual({ id: "request-id" });
      expect(loggerMock.error).toHaveBeenCalledWith({
        code: "xda-send-verification-mail-failed",
        error,
      });
      expect(
        repositoryMock.setHasEmailBeenSentSuccessfully,
      ).toHaveBeenCalledWith("request-id", false);
    });

    it("should save the formatted location of a created request, without its IP", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");

      await service.findOrCreateRequest(params);

      expect(ipGeolocationMock.getLocation).toHaveBeenCalledWith("203.0.112.7");
      expect(repositoryMock.create).toHaveBeenCalledWith(
        expect.objectContaining({ location: "Paris, France" }),
      );
      expect(repositoryMock.create).not.toHaveBeenCalledWith(
        expect.objectContaining({ ip: expect.anything() }),
      );
      expect(loggerMock.warn).not.toHaveBeenCalled();
    });

    it("should save a null location and log a warning when the location cannot be found", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");
      ipGeolocationMock.getLocation.mockResolvedValue(
        new TypeError("fetch failed"),
      );

      await service.findOrCreateRequest(params);

      expect(repositoryMock.create).toHaveBeenCalledWith(
        expect.objectContaining({ location: null }),
      );
      expect(loggerMock.warn).toHaveBeenCalledTimes(1);
      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "xda-ip-geolocation-failed",
        ipGeolocationErrorName: "TypeError",
        ipGeolocationError: "fetch failed",
      });
    });

    it("should log the name of the error when the IP cannot be geolocated", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");
      ipGeolocationMock.getLocation.mockResolvedValue(
        new IpGeolocationNotQueryableIpError(),
      );

      await service.findOrCreateRequest(params);

      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "xda-ip-geolocation-failed",
        ipGeolocationErrorName: "IpGeolocationNotQueryableIpError",
        ipGeolocationError: "The IP address is missing, invalid or not public",
      });
    });

    it("should generate distinct emojis from the configured alphabet", async () => {
      repositoryMock.findLatestNotReviewed.mockResolvedValue(null);
      repositoryMock.create.mockResolvedValue("request-id");

      await service.findOrCreateRequest(params);

      const { emojis } = repositoryMock.create.mock.calls[0][0];
      expect(configServiceMock.get).toHaveBeenCalledWith(
        "CrossDeviceAuthentication",
      );
      expect(emojis).toHaveLength(5);
      expect(new Set(emojis).size).toBe(5);
      const symbols = emojiAlphabet.map(({ symbol }) => symbol);
      emojis.forEach((emoji: string) => expect(symbols).toContain(emoji));
    });
  });

  describe("getNotReviewedRequests", () => {
    it("should return the not reviewed requests of the lowercased email with their formatted device", async () => {
      const createdAt = new Date("2026-01-01T09:58:00.000Z");
      repositoryMock.findNotReviewedByEmail.mockResolvedValue([
        {
          id: "request-id",
          spName: "My SP",
          userAgent: "",
          location: "Paris, France",
          createdAt,
        },
      ]);

      const result = await service.getNotReviewedRequests("User@Example.com");

      expect(repositoryMock.findNotReviewedByEmail).toHaveBeenCalledWith(
        "user@example.com",
      );
      expect(result).toEqual([
        {
          id: "request-id",
          spName: "My SP",
          device: expect.any(String),
          location: "Paris, France",
          createdAt,
        },
      ]);
    });
  });

  describe("getRequestForRequester", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    it("should return the status, the emojis, the email and whether the email was sent of the request bound to the interaction", async () => {
      repositoryMock.findById.mockResolvedValue({
        status: "verification_started",
        emojis: ["🐱", "🐶"],
        hasEmailBeenSentSuccessfully: false,
        email: "user@example.com",
        interactionId: "interaction-id",
      });

      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "interaction-id",
      });

      expect(repositoryMock.findById).toHaveBeenCalledWith(requestId);
      expect(result).toEqual({
        status: "verification_started",
        emojis,
        hasEmailBeenSentSuccessfully: false,
        email: "user@example.com",
      });
    });

    it("should return null when the request is bound to another interaction", async () => {
      repositoryMock.findById.mockResolvedValue({
        status: "created",
        emojis: ["🐱", "🐶"],
        interactionId: "other-interaction-id",
      });

      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
    });

    it("should return null when no request matches", async () => {
      repositoryMock.findById.mockResolvedValue(null);

      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
    });

    it("should return null without looking up when the interaction id is missing", async () => {
      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "",
      });

      expect(result).toBeNull();
      expect(repositoryMock.findById).not.toHaveBeenCalled();
    });
  });

  describe("getRequestForReviewer", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    it("should return the status of the request of the reviewer, whatever the case of their email", async () => {
      repositoryMock.findById.mockResolvedValue({
        status: "approved",
        email: "user@example.com",
      });

      const result = await service.getRequestForReviewer({
        requestId,
        email: "User@Example.com",
      });

      expect(repositoryMock.findById).toHaveBeenCalledWith(requestId);
      expect(result).toEqual({ status: "approved" });
    });

    it("should return null when the request belongs to another email", async () => {
      repositoryMock.findById.mockResolvedValue({
        status: "approved",
        email: "other@example.com",
      });

      const result = await service.getRequestForReviewer({
        requestId,
        email: "user@example.com",
      });

      expect(result).toBeNull();
    });

    it("should return null when no request matches", async () => {
      repositoryMock.findById.mockResolvedValue(null);

      const result = await service.getRequestForReviewer({
        requestId,
        email: "user@example.com",
      });

      expect(result).toBeNull();
    });
  });

  describe("markAsVerificationStarted", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    it("should start the verification of the request of the reviewer with the lowercased email and track it", async () => {
      repositoryMock.startVerification.mockResolvedValue({
        id: requestId,
        status: "created",
        emojis: ["🐱", "🐶"],
      });

      const result = await service.markAsVerificationStarted({
        requestId,
        email: "User@Example.com",
      });

      expect(repositoryMock.startVerification).toHaveBeenCalledWith({
        id: requestId,
        email: "user@example.com",
      });
      expectTrackedOnce(
        "FC_CROSS_DEVICE_AUTHENTICATION_VERIFICATION_STARTED",
        requestId,
      );
      expect(result).toEqual({
        status: "verification_started",
        emojis,
      });
    });

    it.each(["verification_started", "emojis_displayed"])(
      "should keep the %s status without tracking it again",
      async (status) => {
        repositoryMock.startVerification.mockResolvedValue({
          id: requestId,
          status,
          emojis: ["🐱", "🐶"],
        });

        const result = await service.markAsVerificationStarted({
          requestId,
          email: "user@example.com",
        });

        expect(loggerMock.track).not.toHaveBeenCalled();
        expect(result).toEqual({ status, emojis });
      },
    );

    it("should return null when no not reviewed request matches", async () => {
      repositoryMock.startVerification.mockResolvedValue(null);

      const result = await service.markAsVerificationStarted({
        requestId,
        email: "user@example.com",
      });

      expect(result).toBeNull();
      expect(loggerMock.track).not.toHaveBeenCalled();
    });
  });

  describe("markAsEmojisDisplayed", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    it("should mark the emojis of the request of the interaction as displayed and track it", async () => {
      repositoryMock.markEmojisDisplayed.mockResolvedValue(true);

      await service.markAsEmojisDisplayed({
        requestId,
        interactionId: "interaction-id",
      });

      expect(repositoryMock.markEmojisDisplayed).toHaveBeenCalledWith({
        id: requestId,
        interactionId: "interaction-id",
      });
      expectTrackedOnce(
        "FC_CROSS_DEVICE_AUTHENTICATION_EMOJIS_DISPLAYED",
        requestId,
      );
    });

    it("should not track anything when no request whose verification started matches", async () => {
      repositoryMock.markEmojisDisplayed.mockResolvedValue(false);

      await service.markAsEmojisDisplayed({
        requestId,
        interactionId: "interaction-id",
      });

      expect(loggerMock.track).not.toHaveBeenCalled();
    });

    it("should not update anything when the interaction id is missing", async () => {
      await service.markAsEmojisDisplayed({ requestId, interactionId: "" });

      expect(repositoryMock.markEmojisDisplayed).not.toHaveBeenCalled();
    });
  });

  describe("review", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    it("should approve the request of the reviewer with the lowercased email, and store the session of the reviewer", async () => {
      repositoryMock.review.mockResolvedValue(true);

      const result = await service.review({
        requestId,
        email: "User@Example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(repositoryMock.review).toHaveBeenCalledWith({
        id: requestId,
        email: "user@example.com",
        status: "approved",
        reviewerSessionId: "reviewer-session-id",
      });
      expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_APPROVED", requestId);
      expect(rateLimiterMock.reward).toHaveBeenCalledWith(
        "rate-limiter-xda-not-reviewed-requests",
        "user@example.com",
      );
      expect(result).toBe(true);
    });

    it("should reject the request of the reviewer, without storing the session of the reviewer", async () => {
      repositoryMock.review.mockResolvedValue(true);

      const result = await service.review({
        requestId,
        email: "User@Example.com",
        status: RequestStatus.REJECTED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(repositoryMock.review).toHaveBeenCalledWith({
        id: requestId,
        email: "user@example.com",
        status: "rejected",
      });
      expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_REJECTED", requestId);
      expect(rateLimiterMock.reward).toHaveBeenCalledWith(
        "rate-limiter-xda-not-reviewed-requests",
        "user@example.com",
      );
      expect(result).toBe(true);
    });

    it("should return false when no request with displayed emojis matches", async () => {
      repositoryMock.review.mockResolvedValue(false);

      const result = await service.review({
        requestId,
        email: "user@example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(result).toBe(false);
      expect(loggerMock.track).not.toHaveBeenCalled();
      expect(rateLimiterMock.reward).not.toHaveBeenCalled();
    });
  });

  describe("consume", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    it.each([
      [{ reviewerSessionId: "reviewer-session-id" }, "reviewer-session-id"],
      [{}, null],
    ])(
      "should consume the approved request of the interaction and return the session of its reviewer (%o)",
      async (request, reviewerSessionId) => {
        repositoryMock.consume.mockResolvedValue({
          id: requestId,
          ...request,
        });

        const result = await service.consume({
          requestId,
          interactionId: "interaction-id",
        });

        expect(repositoryMock.consume).toHaveBeenCalledWith({
          id: requestId,
          interactionId: "interaction-id",
        });
        expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_CONSUMED", requestId);
        expect(result).toEqual({ reviewerSessionId });
      },
    );

    it("should return null when no approved request matches", async () => {
      repositoryMock.consume.mockResolvedValue(null);

      const result = await service.consume({
        requestId,
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
      expect(loggerMock.track).not.toHaveBeenCalled();
    });

    it("should return null without consuming when the interaction id is missing", async () => {
      const result = await service.consume({ requestId, interactionId: "" });

      expect(result).toBeNull();
      expect(repositoryMock.consume).not.toHaveBeenCalled();
    });
  });
});
