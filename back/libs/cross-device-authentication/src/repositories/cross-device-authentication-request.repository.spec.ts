import { ConfigService } from "#libs/config";
import { getConfigMock } from "#mocks/config";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { RequestStatus } from "../enums";
import { CrossDeviceAuthenticationRequestRepository } from "./cross-device-authentication-request.repository";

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

describe(CrossDeviceAuthenticationRequestRepository.name, () => {
  let repository: CrossDeviceAuthenticationRequestRepository;

  const modelMock = {
    insertOne: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn(),
  };
  const configServiceMock = getConfigMock();

  const requestId = "65a1b2c3d4e5f60718293a4b";
  const now = new Date("2026-01-01T10:00:00.000Z");
  const storedRequest = {
    id: requestId,
    status: "verification_started",
    emojis: ["🐱", "🐶"],
    userAgent: "Mozilla/5.0",
    spName: "My SP",
    interactionId: "interaction-id",
    email: "user@example.com",
    location: "Paris, France",
    createdAt: new Date("2026-01-01T09:58:00.000Z"),
    startedAt: new Date("2026-01-01T09:59:00.000Z"),
    hasEmailBeenSentSuccessfully: true,
    updatedAt: new Date("2026-01-01T09:59:00.000Z"),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.useFakeTimers({ now });
    configServiceMock.get.mockReturnValue({
      requestExpirationDurationInMs: 5 * 60 * 1000,
      maxDelayBetweenRequestCreationAndVerificationStartInMs: 60 * 60 * 1000,
    });

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        CrossDeviceAuthenticationRequestRepository,
        ConfigService,
        {
          provide: getModelToken("CrossDeviceAuthenticationRequest"),
          useValue: modelMock,
        },
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .compile();

    repository = app.get<CrossDeviceAuthenticationRequestRepository>(
      CrossDeviceAuthenticationRequestRepository,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("create", () => {
    it("should store a created request and return its id", async () => {
      modelMock.insertOne.mockResolvedValue({
        _id: { toString: () => requestId },
      });

      const result = await repository.create({
        emojis: ["🐱", "🐶"],
        userAgent: "Mozilla/5.0",
        spName: "My SP",
        email: "user@example.com",
        interactionId: "interaction-id",
        location: "Paris, France",
      });

      expect(modelMock.insertOne).toHaveBeenCalledWith({
        status: "created",
        emojis: ["🐱", "🐶"],
        userAgent: "Mozilla/5.0",
        spName: "My SP",
        email: "user@example.com",
        interactionId: "interaction-id",
        location: "Paris, France",
      });
      expect(result).toBe(requestId);
    });
  });

  describe("setHasEmailBeenSentSuccessfully", () => {
    it.each([true, false])(
      "should store whether the email was sent (%s)",
      async (hasEmailBeenSentSuccessfully) => {
        await repository.setHasEmailBeenSentSuccessfully(
          requestId,
          hasEmailBeenSentSuccessfully,
        );

        expect(modelMock.updateOne).toHaveBeenCalledWith(
          { _id: requestId },
          { hasEmailBeenSentSuccessfully },
        );
      },
    );
  });

  describe("findById", () => {
    it("should return the non-expired request", async () => {
      modelMock.findOne.mockResolvedValue(storedRequest);

      const result = await repository.findById(requestId);

      expect(modelMock.findOne).toHaveBeenCalledWith({
        _id: requestId,
        ...notExpiredFilter,
      });
      expect(result).toEqual(storedRequest);
    });

    it("should return null when no request matches", async () => {
      modelMock.findOne.mockResolvedValue(null);

      const result = await repository.findById(requestId);

      expect(result).toBeNull();
    });

    it("should return null without querying when the id is not a valid ObjectId", async () => {
      const result = await repository.findById("not-an-object-id");

      expect(result).toBeNull();
      expect(modelMock.findOne).not.toHaveBeenCalled();
    });
  });

  describe("findNotReviewedByEmail", () => {
    it("should return the non-expired and not reviewed requests of the email", async () => {
      modelMock.find.mockResolvedValue([storedRequest]);

      const result =
        await repository.findNotReviewedByEmail("user@example.com");

      expect(modelMock.find).toHaveBeenCalledWith({
        status: {
          $in: ["created", "verification_started", "emojis_displayed"],
        },
        email: "user@example.com",
        ...notExpiredFilter,
      });
      expect(result).toEqual([storedRequest]);
    });
  });

  describe("findLatestNotReviewed", () => {
    const params = {
      spName: "My SP",
      email: "user@example.com",
      interactionId: "interaction-id",
    };

    it("should return the id of the latest non-expired and not reviewed request of the interaction for the email and the service provider", async () => {
      modelMock.findOne.mockResolvedValue({ id: requestId });

      const result = await repository.findLatestNotReviewed(params);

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
      expect(result).toBe(requestId);
    });

    it("should return null when no request matches", async () => {
      modelMock.findOne.mockResolvedValue(null);

      const result = await repository.findLatestNotReviewed(params);

      expect(result).toBeNull();
    });
  });

  describe("startVerification", () => {
    it("should set the status of the reviewer's not reviewed request to verification_started, unless the emojis are already displayed, and return the request as it was before", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(storedRequest);

      const result = await repository.startVerification({
        id: requestId,
        email: "user@example.com",
      });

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
      expect(result).toEqual(storedRequest);
    });

    it("should return null when no not reviewed request matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await repository.startVerification({
        id: requestId,
        email: "user@example.com",
      });

      expect(result).toBeNull();
    });

    it("should return null without querying when the id is not a valid ObjectId", async () => {
      const result = await repository.startVerification({
        id: "not-an-object-id",
        email: "user@example.com",
      });

      expect(result).toBeNull();
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("markEmojisDisplayed", () => {
    it("should set the status of the request of the interaction whose verification started to emojis_displayed", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(storedRequest);

      const result = await repository.markEmojisDisplayed({
        id: requestId,
        interactionId: "interaction-id",
      });

      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: requestId,
          status: "verification_started",
          interactionId: "interaction-id",
          ...notExpiredFilter,
        },
        { status: "emojis_displayed", updatedAt: now },
      );
      expect(result).toBe(true);
    });

    it("should return false when no request whose verification started matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await repository.markEmojisDisplayed({
        id: requestId,
        interactionId: "interaction-id",
      });

      expect(result).toBe(false);
    });

    it("should return false without querying when the id is not a valid ObjectId", async () => {
      const result = await repository.markEmojisDisplayed({
        id: "not-an-object-id",
        interactionId: "interaction-id",
      });

      expect(result).toBe(false);
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("review", () => {
    const filter = {
      _id: requestId,
      status: "emojis_displayed",
      email: "user@example.com",
      ...notExpiredFilter,
    };

    it("should set the status of the reviewer's request with displayed emojis and store the given session of the reviewer", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(storedRequest);

      const result = await repository.review({
        id: requestId,
        email: "user@example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(filter, {
        status: "approved",
        updatedAt: now,
        reviewerSessionId: "reviewer-session-id",
      });
      expect(result).toBe(true);
    });

    it("should not store a session of the reviewer when none is given", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(storedRequest);

      const result = await repository.review({
        id: requestId,
        email: "user@example.com",
        status: RequestStatus.REJECTED,
      });

      expect(modelMock.findOneAndUpdate).toHaveBeenCalledWith(filter, {
        status: "rejected",
        updatedAt: now,
      });
      expect(result).toBe(true);
    });

    it("should return false when no request with displayed emojis matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await repository.review({
        id: requestId,
        email: "user@example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(result).toBe(false);
    });

    it("should return false without querying when the id is not a valid ObjectId", async () => {
      const result = await repository.review({
        id: "not-an-object-id",
        email: "user@example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(result).toBe(false);
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("consume", () => {
    it("should consume the approved request of the interaction, remove the session of its reviewer and return the request as it was before", async () => {
      const approvedRequest = {
        ...storedRequest,
        status: "approved",
        reviewerSessionId: "reviewer-session-id",
      };
      modelMock.findOneAndUpdate.mockResolvedValue(approvedRequest);

      const result = await repository.consume({
        id: requestId,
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
          $set: { status: "consumed", updatedAt: now },
          $unset: { reviewerSessionId: "" },
        },
      );
      expect(result).toEqual(approvedRequest);
    });

    it("should return null when no approved request matches", async () => {
      modelMock.findOneAndUpdate.mockResolvedValue(null);

      const result = await repository.consume({
        id: requestId,
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
    });

    it("should return null without querying when the id is not a valid ObjectId", async () => {
      const result = await repository.consume({
        id: "not-an-object-id",
        interactionId: "interaction-id",
      });

      expect(result).toBeNull();
      expect(modelMock.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });
});
