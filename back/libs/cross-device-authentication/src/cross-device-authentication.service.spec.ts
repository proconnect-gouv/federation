import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { MailerService } from "#libs/mailer";
import { getConfigMock } from "#mocks/config";
import { getLoggerMock } from "#mocks/logger";
import { getMailerServiceMock } from "#mocks/mailer";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { CrossDeviceAuthenticationService } from "./cross-device-authentication.service";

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
  const storedEmojiChoices = [
    ["🦊", "🐼"],
    ["🐱", "🐶"],
  ];
  const emojiChoices = [
    [
      { symbol: "🦊", label: "Renard" },
      { symbol: "🐼", label: "Panda" },
    ],
    emojis,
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
      userAgent: "Mozilla/5.0",
      spName: "My SP",
      email: "User@Example.com",
      interactionId: "interaction-id",
    };

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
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
      expect(result).toEqual({ _id: "existing-request-id" });
    });

    it("should store a created request when there is no recent request", async () => {
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });

      const result = await service.findOrCreateRequest(params);

      expect(result).toEqual({ _id: "request-id" });
      expect(modelMock.insertOne).toHaveBeenCalledWith({
        status: "created",
        emojis: expect.any(Array),
        emojiChoices: expect.any(Array),
        userAgent: "Mozilla/5.0",
        spName: "My SP",
        email: "user@example.com",
        interactionId: "interaction-id",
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
          'href="https://proconnect.gouv.fr/xda"',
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

    it("should generate a decoy distinct from the emojis, among which the emojis appear once", async () => {
      // A tiny alphabet, so that the decoy would often be the emojis
      configServiceMock.get.mockReturnValue({
        emojiAlphabet: emojiAlphabet.slice(0, 2),
        emojiCodeLength: 1,
        xdaLink: "https://proconnect.gouv.fr/xda",
      });
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });

      for (let i = 0; i < 20; i++) {
        await service.findOrCreateRequest(params);
        const { emojis, emojiChoices } = modelMock.insertOne.mock.calls[i][0];
        expect(emojiChoices).toHaveLength(2);
        expect(emojiChoices[0]).not.toEqual(emojiChoices[1]);
        expect(emojiChoices).toContainEqual(emojis);
        emojiChoices.forEach((choice: string[]) => {
          expect(choice).toHaveLength(1);
          expect(["🐶", "🐱"]).toContain(choice[0]);
        });
      }
    });

    it("should put the emojis at a random position among the choices", async () => {
      modelMock.findOne.mockResolvedValue(null);
      modelMock.insertOne.mockResolvedValue({ _id: "request-id" });

      const positions = new Set<number>();
      for (let i = 0; i < 50; i++) {
        await service.findOrCreateRequest(params);
        const { emojis, emojiChoices } = modelMock.insertOne.mock.calls[i][0];
        positions.add(
          emojiChoices.findIndex(
            (choice: string[]) => choice.join() === emojis.join(),
          ),
        );
      }

      expect(positions).toEqual(new Set([0, 1]));
    });
  });

  describe("getNotReviewedRequests", () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should find the unexpired not reviewed requests for the lowercased email", async () => {
      modelMock.find.mockResolvedValue([
        {
          id: "request-id",
          status: "created",
          spName: "My SP",
          userAgent:
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0",
          createdAt: new Date("2026-01-01T09:58:00.000Z"),
        },
      ]);

      const result = await service.getNotReviewedRequests("User@Example.com");

      expect(modelMock.find).toHaveBeenCalledWith({
        status: {
          $in: ["created", "verification_started", "emojis_displayed"],
        },
        email: "user@example.com",
        ...notExpiredFilter,
      });
      expect(result).toEqual([
        {
          id: "request-id",
          spName: "My SP",
          device: "Firefox sur Windows",
          createdAt: new Date("2026-01-01T09:58:00.000Z"),
        },
      ]);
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

    it("should return the status, the emojis and whether the email was sent", async () => {
      modelMock.findOne.mockResolvedValue({
        status: "verification_started",
        emojis: ["🐱", "🐶"],
        hasEmailBeenSentSuccessfully: false,
      });

      const result = await service.getRequestForRequester({
        requestId,
        interactionId: "interaction-id",
      });

      expect(result).toEqual({
        status: "verification_started",
        emojis,
        hasEmailBeenSentSuccessfully: false,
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

    it("should return the status and the rejection reason of the reviewer's non-expired request", async () => {
      modelMock.findOne.mockResolvedValue({
        status: "rejected",
        rejectionReason: "wrong_emojis_selected",
      });

      const result = await service.getRequestForReviewer({
        requestId,
        email: "User@Example.com",
      });

      expect(modelMock.findOne).toHaveBeenCalledWith({
        _id: requestId,
        email: "user@example.com",
        ...notExpiredFilter,
      });
      expect(result).toEqual({
        status: "rejected",
        rejectionReason: "wrong_emojis_selected",
      });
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
        emojiChoices: storedEmojiChoices,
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
          "emojiChoices.0": { $exists: true },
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
        emojiChoices,
      });
    });

    it.each(["verification_started", "emojis_displayed"])(
      "should keep the %s status without tracking it again",
      async (status) => {
        modelMock.findOneAndUpdate.mockResolvedValue({
          id: requestId,
          status,
          emojis: ["🐱", "🐶"],
          emojiChoices: storedEmojiChoices,
        });

        const result = await service.markAsVerificationStarted({
          requestId,
          email: "user@example.com",
        });

        expect(loggerMock.track).not.toHaveBeenCalled();
        expect(result).toEqual({ status, emojiChoices });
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

  describe("selectEmojis", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";
    const filter = {
      _id: requestId,
      status: "emojis_displayed",
      email: "user@example.com",
      ...notExpiredFilter,
    };
    const params = {
      requestId,
      email: "User@Example.com",
      reviewerSessionId: "reviewer-session-id",
    };

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
      modelMock.findOne.mockResolvedValue({
        emojis: ["🐱", "🐶"],
        emojiChoices: storedEmojiChoices,
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should approve the reviewer's unexpired request with displayed emojis when they select its emojis, and store the session of the reviewer", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue({ id: requestId });

      const result = await service.selectEmojis({ ...params, choiceIndex: 1 });

      expect(modelMock.findOne).toHaveBeenCalledWith(
        { ...filter, "emojiChoices.0": { $exists: true } },
        { emojis: true, emojiChoices: true },
      );
      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(filter, {
        status: "approved",
        updatedAt: new Date("2026-01-01T10:00:00.000Z"),
        reviewerSessionId: "reviewer-session-id",
      });
      expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_APPROVED", requestId);
      expect(result).toBe(true);
    });

    it.each([0, 2])(
      "should reject the request, without storing the session of the reviewer, when they select the choice %i that is not its emojis",
      async (choiceIndex) => {
        modelMock.findOneAndUpdate.mockResolvedValue({ id: requestId });

        const result = await service.selectEmojis({ ...params, choiceIndex });

        expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(filter, {
          status: "rejected",
          updatedAt: new Date("2026-01-01T10:00:00.000Z"),
          rejectionReason: "wrong_emojis_selected",
        });
        expectTrackedOnce(
          "FC_CROSS_DEVICE_AUTHENTICATION_WRONG_EMOJIS_SELECTED",
          requestId,
        );
        expect(result).toBe(true);
      },
    );

    it("should return false without updating when no unexpired request with displayed emojis and choices matches", async () => {
      modelMock.findOne.mockResolvedValue(null);

      const result = await service.selectEmojis({ ...params, choiceIndex: 1 });

      expect(result).toBe(false);
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
      expect(loggerMock.track).not.toHaveBeenCalled();
    });

    it("should return false when the request was reviewed meanwhile", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await service.selectEmojis({ ...params, choiceIndex: 1 });

      expect(result).toBe(false);
      expect(loggerMock.track).not.toHaveBeenCalled();
    });

    it("should return false without querying when the id is not a valid ObjectId", async () => {
      const result = await service.selectEmojis({
        ...params,
        requestId: "not-an-object-id",
        choiceIndex: 1,
      });

      expect(result).toBe(false);
      expect(modelMock.findOne).not.toHaveBeenCalled();
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("reject", () => {
    const requestId = "65a1b2c3d4e5f60718293a4b";

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should reject the reviewer's unexpired request with displayed emojis", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue({ id: requestId });

      const result = await service.reject({
        requestId,
        email: "User@Example.com",
      });

      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: requestId,
          status: "emojis_displayed",
          email: "user@example.com",
          ...notExpiredFilter,
        },
        {
          status: "rejected",
          updatedAt: new Date("2026-01-01T10:00:00.000Z"),
          rejectionReason: "rejected_by_reviewer",
        },
      );
      expectTrackedOnce("FC_CROSS_DEVICE_AUTHENTICATION_REJECTED", requestId);
      expect(result).toBe(true);
    });

    it("should return false when no unexpired request with displayed emojis matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await service.reject({
        requestId,
        email: "user@example.com",
      });

      expect(result).toBe(false);
      expect(loggerMock.track).not.toHaveBeenCalled();
    });

    it("should return false without querying when the id is not a valid ObjectId", async () => {
      const result = await service.reject({
        requestId: "not-an-object-id",
        email: "user@example.com",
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
});
