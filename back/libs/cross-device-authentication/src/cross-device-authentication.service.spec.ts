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
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { RateLimiterRes } from "rate-limiter-flexible";
import { CrossDeviceAuthenticationService } from "./cross-device-authentication.service";
import { RequestStatus } from "./enums";
import { XdaTooManyRequests } from "./exceptions";

const notExpiredFilter = {
  $or: [
    {
      status: "created",
      createdAt: { $gt: new Date("2026-01-01T09:00:00.000Z") },
    },
    {
      status: { $ne: "created" },
      startedAt: { $gt: new Date("2026-01-01T09:55:00.000Z") },
    },
  ],
};

describe(CrossDeviceAuthenticationService.name, () => {
  let service: CrossDeviceAuthenticationService;

  const modelMock = {
    insertOne: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn(),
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
      requestExpirationDurationInMs: 5 * 60 * 1000,
      maxDelayBetweenRequestCreationAndVerificationStartInMs: 60 * 60 * 1000,
      xdaLink: "https://proconnect.gouv.fr/xda",
      newDeviceSignInSupportLink: "https://proconnect.crisp.help/fr/xda",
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
          provide: getModelToken("CrossDeviceAuthenticationRequest"),
          useValue: modelMock,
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
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
      rateLimiterMock.consume.mockResolvedValue({});
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should return the latest unexpired and not reviewed request of the interaction for the lowercased email and the service provider", async () => {
      modelMock.findOne.mockResolvedValue({ _id: "existing-request-id" });

      const result = await service.findOrCreateRequest(params);

      expect(modelMock.findOne).toHaveBeenCalledWith(
        {
          status: {
            $in: ["created", "verification_started", "emojis_displayed"],
          },
          spName: "My SP",
          email: "user@example.com",
          interactionId: "interaction-id",
          ...notExpiredFilter,
        },
        { _id: true },
        { sort: { createdAt: -1 } },
      );
      expect(modelMock.insertOne).not.toHaveBeenCalled();
      expect(loggerMock.track).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
      expect(modelMock.updateOne).not.toHaveBeenCalled();
      expect(ipGeolocationMock.getLocation).not.toHaveBeenCalled();
      expect(result).toEqual({ _id: "existing-request-id" });
    });

    it("should not count against the rate limits when an existing request is returned", async () => {
      modelMock.findOne.mockResolvedValue({ _id: "existing-request-id" });

      await service.findOrCreateRequest(params);

      expect(rateLimiterMock.consume).not.toHaveBeenCalled();
    });

    it("should consume the not reviewed requests limit, then the created requests limit, for the lowercased email before creating a request", async () => {
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });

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
        modelMock.insertOne.mock.invocationCallOrder[0],
      );
      expect(rateLimiterMock.reward).not.toHaveBeenCalled();
      expect(modelMock.insertOne).toHaveBeenCalledTimes(1);
    });

    it("should throw without consuming the created requests limit when the user has too many not reviewed requests", async () => {
      modelMock.findOne.mockResolvedValue(null);
      rateLimiterMock.consume.mockRejectedValueOnce(new RateLimiterRes());

      await expect(service.findOrCreateRequest(params)).rejects.toThrow(
        XdaTooManyRequests,
      );

      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "xda-too-many-not-reviewed-requests",
      });
      expect(rateLimiterMock.consume).toHaveBeenCalledTimes(1);
      expect(rateLimiterMock.reward).not.toHaveBeenCalled();
      expect(modelMock.insertOne).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
    });

    it("should throw when the user created too many requests recently", async () => {
      modelMock.findOne.mockResolvedValue(null);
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
      expect(modelMock.insertOne).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
    });

    it("should not create the request when the rate limiter fails", async () => {
      const error = new Error("Redis down");
      modelMock.findOne.mockResolvedValue(null);
      rateLimiterMock.consume.mockRejectedValue(error);

      await expect(service.findOrCreateRequest(params)).rejects.toThrow(
        XdaTooManyRequests,
      );

      expect(modelMock.insertOne).not.toHaveBeenCalled();
      expect(mailerMock.sendMail).not.toHaveBeenCalled();
    });

    it("should store a created request when there is no recent request", async () => {
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });

      const result = await service.findOrCreateRequest(params);

      expect(result).toEqual({ _id: "request-id" });
      expect(modelMock.insertOne).toHaveBeenCalledWith({
        status: "created",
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
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });
      mailerMock.sendMail.mockResolvedValue({ messageId: "message-id" });

      await service.findOrCreateRequest(params);

      expect(mailerMock.sendMail).toHaveBeenCalledTimes(1);
      expect(mailerMock.sendMail).toHaveBeenCalledWith({
        to: "User@Example.com",
        subject: "Connexion via un appareil vérifié",
        htmlContent: expect.stringContaining(
          'href="https://proconnect.gouv.fr/xda?email=User%40Example.com"',
        ),
      });
      expect(mailerMock.sendMail.mock.calls[0][0].htmlContent).not.toContain(
        "https://https://",
      );
      expect(modelMock.insertOne.mock.invocationCallOrder[0]).toBeLessThan(
        mailerMock.sendMail.mock.invocationCallOrder[0],
      );
      expect(modelMock.updateOne).toHaveBeenCalledWith(
        { _id: "request-id" },
        { hasEmailBeenSentSuccessfully: true },
      );
    });

    describe("link of the verification email", () => {
      const getXdaLink = () => {
        const htmlContent: string =
          mailerMock.sendMail.mock.calls[0][0].htmlContent;
        const href = htmlContent.match(/href="([^"]*\/xda[^"]*)"/)?.[1];
        return new URL(href!.replaceAll("&amp;", "&"));
      };

      beforeEach(() => {
        modelMock.findOne.mockResolvedValue(null);
        modelMock.insertOne.mockResolvedValue({ _id: "request-id" });
        mailerMock.sendMail.mockResolvedValue({ messageId: "message-id" });
      });

      it("should only carry the email the verification email is sent to when no essential acr is requested", async () => {
        await service.findOrCreateRequest(params);

        const xdaLink = getXdaLink();
        expect(xdaLink.origin + xdaLink.pathname).toBe(
          "https://proconnect.gouv.fr/xda",
        );
        expect([...xdaLink.searchParams]).toEqual([
          ["email", "User@Example.com"],
        ]);
      });

      it("should carry the essential acrs requested by the service provider, separated by spaces", async () => {
        await service.findOrCreateRequest({
          ...params,
          essentialAcrs: "eidas2 eidas3",
        });

        expect([...getXdaLink().searchParams]).toEqual([
          ["email", "User@Example.com"],
          ["essential_acrs", "eidas2 eidas3"],
        ]);
      });

      it("should encode the plus sign of an email", async () => {
        await service.findOrCreateRequest({
          ...params,
          email: "user+xda@example.com",
        });

        expect(mailerMock.sendMail.mock.calls[0][0].htmlContent).toContain(
          "?email=user%2Bxda%40example.com",
        );
        expect(getXdaLink().searchParams.get("email")).toBe(
          "user+xda@example.com",
        );
      });

      it("should not store the essential acrs in the request", async () => {
        await service.findOrCreateRequest({
          ...params,
          essentialAcrs: "eidas2 eidas3",
        });

        expect(modelMock.insertOne).toHaveBeenCalledWith(
          expect.not.objectContaining({ essentialAcrs: expect.anything() }),
        );
      });
    });

    it("should still create the request and log an error when the verification email fails", async () => {
      const error = new Error("SMTP down");
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });
      mailerMock.sendMail.mockRejectedValue(error);

      const result = await service.findOrCreateRequest(params);

      expect(result).toEqual({ _id: "request-id" });
      expect(loggerMock.error).toHaveBeenCalledWith({
        code: "xda-send-verification-mail-failed",
        error,
      });
      expect(modelMock.updateOne).toHaveBeenCalledWith(
        { _id: "request-id" },
        { hasEmailBeenSentSuccessfully: false },
      );
    });

    it("should save the formatted location of a created request, without its IP", async () => {
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });

      await service.findOrCreateRequest(params);

      expect(ipGeolocationMock.getLocation).toHaveBeenCalledWith("203.0.112.7");
      expect(modelMock.insertOne).toHaveBeenCalledWith(
        expect.objectContaining({ location: "Paris, France" }),
      );
      expect(modelMock.insertOne).not.toHaveBeenCalledWith(
        expect.objectContaining({ ip: expect.anything() }),
      );
      expect(loggerMock.warn).not.toHaveBeenCalled();
    });

    it("should save a null location and log a warning when the location cannot be found", async () => {
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });
      ipGeolocationMock.getLocation.mockResolvedValue(
        new TypeError("fetch failed"),
      );

      await service.findOrCreateRequest(params);

      expect(modelMock.insertOne).toHaveBeenCalledWith(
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
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });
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
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });

      await service.findOrCreateRequest(params);

      const { emojis } = modelMock.insertOne.mock.calls[0][0];
      expect(configServiceMock.get).toHaveBeenCalledWith(
        "CrossDeviceAuthentication",
      );
      expect(emojis).toHaveLength(5);
      expect(new Set(emojis).size).toBe(5);
      const symbols = emojiAlphabet.map(({ symbol }) => symbol);
      emojis.forEach((emoji: string) => expect(symbols).toContain(emoji));
    });
  });

  describe("getRequestForRequester", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should only look up a non-expired request bound to the interaction", async () => {
      modelMock.findOne.mockResolvedValue({
        status: "created",
        emojis: ["🐱", "🐶"],
      });

      await service.getRequestForRequester({
        requestId,
        interactionId: "interaction-id",
      });

      expect(modelMock.findOne).toHaveBeenCalledWith({
        _id: requestId,
        interactionId: "interaction-id",
        ...notExpiredFilter,
      });
    });

    it("should return the status, the emojis, the email and whether the email was sent", async () => {
      modelMock.findOne.mockResolvedValue({
        status: "verification_started",
        emojis: ["🐱", "🐶"],
        hasEmailBeenSentSuccessfully: false,
        email: "user@example.com",
      });

      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "interaction-id",
      });

      expect(result).toEqual({
        status: "verification_started",
        emojis,
        hasEmailBeenSentSuccessfully: false,
        email: "user@example.com",
      });
    });

    it("should return null when no request matches", async () => {
      modelMock.findOne.mockResolvedValue(null);

      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
    });

    it("should return null without querying when the id is not a valid ObjectId", async () => {
      const result = await service.getRequestForRequester({
        requestId: "not-an-object-id",
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
      expect(modelMock.findOne).not.toHaveBeenCalled();
    });

    it("should return null without querying when the interaction id is missing", async () => {
      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "",
      });

      expect(result).toBeNull();
      expect(modelMock.findOne).not.toHaveBeenCalled();
    });
  });

  describe("getRequestForReviewer", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should return the status of the reviewer's non-expired request", async () => {
      modelMock.findOne.mockResolvedValue({ status: "approved" });

      const result = await service.getRequestForReviewer({
        requestId,
        email: "User@Example.com",
      });

      expect(modelMock.findOne).toHaveBeenCalledWith({
        _id: requestId,
        email: "user@example.com",
        ...notExpiredFilter,
      });
      expect(result).toEqual({ status: "approved" });
    });

    it("should return null when no request matches", async () => {
      modelMock.findOne.mockResolvedValue(null);

      const result = await service.getRequestForReviewer({
        requestId,
        email: "user@example.com",
      });

      expect(result).toBeNull();
    });

    it("should return null without querying when the id is not a valid ObjectId", async () => {
      const result = await service.getRequestForReviewer({
        requestId: "not-an-object-id",
        email: "user@example.com",
      });

      expect(result).toBeNull();
      expect(modelMock.findOne).not.toHaveBeenCalled();
    });
  });

  describe("markAsVerificationStarted", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should set the status of the reviewer's not reviewed request to verification_started, unless the emojis are already displayed", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue({
        id: requestId,
        status: "created",
        spName: "My SP",
        emojis: ["🐱", "🐶"],
      });

      const result = await service.markAsVerificationStarted({
        requestId,
        email: "User@Example.com",
      });

      const now = new Date("2026-01-01T10:00:00.000Z");
      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: requestId,
          status: {
            $in: ["created", "verification_started", "emojis_displayed"],
          },
          email: "user@example.com",
          ...notExpiredFilter,
        },
        [
          {
            $set: {
              status: {
                $cond: [
                  { $eq: ["$status", "emojis_displayed"] },
                  "$status",
                  "verification_started",
                ],
              },
              updatedAt: now,
              startedAt: { $ifNull: ["$startedAt", now] },
            },
          },
        ],
        { updatePipeline: true },
      );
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
        modelMock.findOneAndUpdate.mockResolvedValue({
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
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await service.markAsVerificationStarted({
        requestId,
        email: "user@example.com",
      });

      expect(result).toBeNull();
    });

    it("should return null without querying when the id is not a valid ObjectId", async () => {
      const result = await service.markAsVerificationStarted({
        requestId: "not-an-object-id",
        email: "user@example.com",
      });

      expect(result).toBeNull();
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("markAsEmojisDisplayed", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should set the status of the request of the interaction whose verification started to emojis_displayed", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue({ id: requestId });

      await service.markAsEmojisDisplayed({
        requestId,
        interactionId: "interaction-id",
      });

      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: requestId,
          status: "verification_started",
          interactionId: "interaction-id",
          ...notExpiredFilter,
        },
        {
          status: "emojis_displayed",
          updatedAt: new Date("2026-01-01T10:00:00.000Z"),
        },
      );
      expectTrackedOnce(
        "FC_CROSS_DEVICE_AUTHENTICATION_EMOJIS_DISPLAYED",
        requestId,
      );
    });

    it("should not track anything when no request whose verification started matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      await service.markAsEmojisDisplayed({
        requestId,
        interactionId: "interaction-id",
      });

      expect(loggerMock.track).not.toHaveBeenCalled();
    });

    it.each([
      { requestId: "not-an-object-id", interactionId: "interaction-id" },
      { requestId, interactionId: "" },
    ])(
      "should not query when the id is invalid or the interaction id is missing (%o)",
      async (params) => {
        await service.markAsEmojisDisplayed(params);

        expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
      },
    );
  });

  describe("review", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";
    const filter = {
      _id: requestId,
      status: "emojis_displayed",
      email: "user@example.com",
      ...notExpiredFilter,
    };

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should approve the reviewer's unexpired request with displayed emojis, and store the session of the reviewer", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue({ id: requestId });

      const result = await service.review({
        requestId,
        email: "User@Example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(filter, {
        status: "approved",
        updatedAt: new Date("2026-01-01T10:00:00.000Z"),
        reviewerSessionId: "reviewer-session-id",
      });
      expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_APPROVED", requestId);
      expect(rateLimiterMock.reward).toHaveBeenCalledWith(
        "rate-limiter-xda-not-reviewed-requests",
        "user@example.com",
      );
      expect(result).toBe(true);
    });

    it("should reject the reviewer's unexpired request with displayed emojis, without storing the session of the reviewer", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue({ id: requestId });

      const result = await service.review({
        requestId,
        email: "User@Example.com",
        status: RequestStatus.REJECTED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(filter, {
        status: "rejected",
        updatedAt: new Date("2026-01-01T10:00:00.000Z"),
      });
      expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_REJECTED", requestId);
      expect(rateLimiterMock.reward).toHaveBeenCalledWith(
        "rate-limiter-xda-not-reviewed-requests",
        "user@example.com",
      );
      expect(result).toBe(true);
    });

    it("should return false when no unexpired request with displayed emojis matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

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

    it("should return false without querying when the id is not a valid ObjectId", async () => {
      const result = await service.review({
        requestId: "not-an-object-id",
        email: "user@example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(result).toBe(false);
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("consume", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it.each([
      [{ reviewerSessionId: "reviewer-session-id" }, "reviewer-session-id"],
      [{}, null],
    ])(
      "should consume the approved request of the interaction, remove the session of its reviewer and return it (%o)",
      async (request, reviewerSessionId) => {
        modelMock.findOneAndUpdate.mockResolvedValue({
          id: requestId,
          ...request,
        });

        const result = await service.consume({
          requestId,
          interactionId: "interaction-id",
        });

        expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(
          {
            _id: requestId,
            status: "approved",
            interactionId: "interaction-id",
            ...notExpiredFilter,
          },
          {
            $set: {
              status: "consumed",
              updatedAt: new Date("2026-01-01T10:00:00.000Z"),
            },
            $unset: { reviewerSessionId: "" },
          },
        );
        expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_CONSUMED", requestId);
        expect(result).toEqual({ reviewerSessionId });
      },
    );

    it("should return null when no approved request matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await service.consume({
        requestId,
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
      expect(loggerMock.track).not.toHaveBeenCalled();
    });

    it.each([
      { requestId: "not-an-object-id", interactionId: "interaction-id" },
      { requestId, interactionId: "" },
    ])(
      "should return null without querying when the id is invalid or the interaction id is missing (%o)",
      async (params) => {
        const result = await service.consume(params);

        expect(result).toBeNull();
        expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
      },
    );
  });

  describe("sendNewDeviceSignInMail", () => {
    const params = { email: "user@example.com", spName: "My SP" };

    it("should warn the user that a new device was verified, with the service provider and the support link", async () => {
      await service.sendNewDeviceSignInMail(params);

      expect(mailerMock.sendMail).toHaveBeenCalledTimes(1);
      expect(mailerMock.sendMail).toHaveBeenCalledWith({
        to: "user@example.com",
        subject: "Nouvel appareil vérifié sur ProConnect",
        htmlContent: expect.any(String),
      });
      const { htmlContent } = mailerMock.sendMail.mock.calls[0][0];
      expect(htmlContent).toContain("My SP");
      expect(htmlContent).toContain(
        'href="https://proconnect.crisp.help/fr/xda"',
      );
    });

    it("should log an error without throwing when the email fails", async () => {
      const error = new Error("SMTP down");
      mailerMock.sendMail.mockRejectedValue(error);

      await expect(
        service.sendNewDeviceSignInMail(params),
      ).resolves.toBeUndefined();
      expect(loggerMock.error).toHaveBeenCalledWith({
        code: "xda-send-new-device-sign-in-mail-failed",
        error,
      });
    });
  });
});
