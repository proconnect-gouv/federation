import { ConfigService } from "#libs/config";
import { RedisService } from "#libs/redis";
import { getConfigMock } from "#mocks/config";
import { Test, TestingModule } from "@nestjs/testing";
import MockRedis from "ioredis-mock";
import { RequestStatus } from "../enums";
import { CrossDeviceAuthenticationRequestRepository } from "./cross-device-authentication-request.repository";

const MINUTE = 60 * 1000;

describe(CrossDeviceAuthenticationRequestRepository.name, () => {
  let repository: CrossDeviceAuthenticationRequestRepository;
  let now: number;

  const redis = new MockRedis();
  const configServiceMock = getConfigMock();

  const newRequest = {
    emojis: ["🐱", "🐶"],
    userAgent: "Mozilla/5.0",
    spName: "My SP",
    email: "user@example.com",
    interactionId: "interaction-id",
    location: "Paris, France",
  };

  const advanceTime = (durationInMs: number) => {
    now += durationInMs;
  };

  const createRequestWithEmojisDisplayed = async () => {
    const id = await repository.create(newRequest);
    await repository.startVerification({ id, email: "user@example.com" });
    await repository.markEmojisDisplayed({
      id,
      interactionId: "interaction-id",
    });
    return id;
  };

  const createApprovedRequest = async () => {
    const id = await createRequestWithEmojisDisplayed();
    await repository.review({
      id,
      email: "user@example.com",
      status: RequestStatus.APPROVED,
      reviewerSessionId: "reviewer-session-id",
    });
    return id;
  };

  beforeEach(async () => {
    jest.restoreAllMocks();
    await redis.flushall();
    now = new Date("2026-01-01T10:00:00.000Z").getTime();
    jest.spyOn(Date, "now").mockImplementation(() => now);
    configServiceMock.get.mockReturnValue({
      requestExpirationDurationInMs: 10 * MINUTE,
      maxDelayBetweenRequestCreationAndVerificationStartInMs: 45 * MINUTE,
    });

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        CrossDeviceAuthenticationRequestRepository,
        ConfigService,
        { provide: RedisService, useValue: { client: redis } },
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .compile();

    repository = app.get<CrossDeviceAuthenticationRequestRepository>(
      CrossDeviceAuthenticationRequestRepository,
    );
  });

  afterAll(() => {
    redis.disconnect();
  });

  describe("create", () => {
    it("should store a created request under a random UUID", async () => {
      const id = await repository.create(newRequest);

      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(await repository.findById(id)).toEqual({
        id,
        status: "created",
        ...newRequest,
        createdAt: new Date("2026-01-01T10:00:00.000Z"),
        updatedAt: new Date("2026-01-01T10:00:00.000Z"),
      });
    });

    it("should store a request without location", async () => {
      const id = await repository.create({ ...newRequest, location: null });

      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({ location: null }),
      );
    });

    it("should expire the request and the index of its email after the maximum delay before the verification starts", async () => {
      const id = await repository.create(newRequest);

      expect(await redis.pttl(`xda-request:${id}`)).toBe(45 * MINUTE);
      expect(await redis.pttl("xda-requests-by-email:user@example.com")).toBe(
        45 * MINUTE,
      );

      advanceTime(45 * MINUTE + 1);
      expect(await repository.findById(id)).toBeNull();
    });
  });

  describe("setHasEmailBeenSentSuccessfully", () => {
    it.each([true, false])(
      "should store whether the email was sent (%s)",
      async (hasEmailBeenSentSuccessfully) => {
        const id = await repository.create(newRequest);

        await repository.setHasEmailBeenSentSuccessfully(
          id,
          hasEmailBeenSentSuccessfully,
        );

        expect(await repository.findById(id)).toEqual(
          expect.objectContaining({ hasEmailBeenSentSuccessfully }),
        );
      },
    );

    it("should not recreate an expired request", async () => {
      const id = await repository.create(newRequest);
      advanceTime(45 * MINUTE + 1);

      await repository.setHasEmailBeenSentSuccessfully(id, true);

      expect(await redis.exists(`xda-request:${id}`)).toBe(0);
    });
  });

  describe("findById", () => {
    it("should return null when no request matches", async () => {
      expect(
        await repository.findById("8b9e3c5a-1f2d-4e6b-9a7c-0d1e2f3a4b5c"),
      ).toBeNull();
    });

    it("should return null without querying when the id is not a valid UUID", async () => {
      const hgetall = jest.spyOn(redis, "hgetall");

      expect(await repository.findById("not-a-uuid")).toBeNull();
      expect(hgetall).not.toHaveBeenCalled();
    });
  });

  describe("findNotReviewedByEmail", () => {
    it("should return the not reviewed requests of the email", async () => {
      const createdId = await repository.create(newRequest);
      const displayedId = await createRequestWithEmojisDisplayed();
      await createApprovedRequest();
      await repository.create({ ...newRequest, email: "other@example.com" });

      const result =
        await repository.findNotReviewedByEmail("user@example.com");

      expect(result.map(({ id }) => id).sort()).toEqual(
        [createdId, displayedId].sort(),
      );
    });

    it("should remove the expired requests from the index of the email", async () => {
      const expiredId = await repository.create(newRequest);
      advanceTime(40 * MINUTE);
      const id = await repository.create(newRequest);
      advanceTime(6 * MINUTE);

      const result =
        await repository.findNotReviewedByEmail("user@example.com");

      expect(result.map(({ id }) => id)).toEqual([id]);
      expect(
        await redis.zscore("xda-requests-by-email:user@example.com", expiredId),
      ).toBeNull();
    });

    it("should keep listing a request whose verification started after its index was due to expire", async () => {
      const id = await repository.create(newRequest);
      advanceTime(44 * MINUTE);
      await repository.startVerification({ id, email: "user@example.com" });
      advanceTime(5 * MINUTE);

      const result =
        await repository.findNotReviewedByEmail("user@example.com");

      expect(result.map(({ id }) => id)).toEqual([id]);
    });

    it("should return an empty list when the email has no request", async () => {
      expect(
        await repository.findNotReviewedByEmail("user@example.com"),
      ).toEqual([]);
    });
  });

  describe("findLatestNotReviewed", () => {
    const params = {
      spName: "My SP",
      email: "user@example.com",
      interactionId: "interaction-id",
    };

    it("should return the id of the latest not reviewed request of the interaction for the email and the service provider", async () => {
      await repository.create(newRequest);
      advanceTime(1000);
      const latestId = await repository.create(newRequest);
      advanceTime(1000);
      await repository.create({ ...newRequest, spName: "Other SP" });
      await repository.create({
        ...newRequest,
        interactionId: "other-interaction-id",
      });

      expect(await repository.findLatestNotReviewed(params)).toBe(latestId);
    });

    it("should return null when the requests of the interaction are reviewed", async () => {
      await createApprovedRequest();

      expect(await repository.findLatestNotReviewed(params)).toBeNull();
    });
  });

  describe("startVerification", () => {
    it("should start the verification of the reviewer's created request and return the request as it was before", async () => {
      const id = await repository.create(newRequest);
      advanceTime(MINUTE);

      const result = await repository.startVerification({
        id,
        email: "user@example.com",
      });

      expect(result).toEqual(
        expect.objectContaining({
          id,
          status: "created",
          emojis: ["🐱", "🐶"],
        }),
      );
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({
          status: "verification_started",
          startedAt: new Date("2026-01-01T10:01:00.000Z"),
          updatedAt: new Date("2026-01-01T10:01:00.000Z"),
        }),
      );
    });

    it("should expire the request once the expiration duration has passed since the verification started", async () => {
      const id = await repository.create(newRequest);

      await repository.startVerification({ id, email: "user@example.com" });

      expect(await redis.pttl(`xda-request:${id}`)).toBe(10 * MINUTE);
      advanceTime(10 * MINUTE + 1);
      expect(await repository.findById(id)).toBeNull();
    });

    it("should not extend the request when the verification starts again", async () => {
      const id = await repository.create(newRequest);
      await repository.startVerification({ id, email: "user@example.com" });
      advanceTime(5 * MINUTE);

      const result = await repository.startVerification({
        id,
        email: "user@example.com",
      });

      expect(result).toEqual(
        expect.objectContaining({ status: "verification_started" }),
      );
      expect(await redis.pttl(`xda-request:${id}`)).toBe(5 * MINUTE);
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({
          startedAt: new Date("2026-01-01T10:00:00.000Z"),
        }),
      );
    });

    it("should keep the emojis_displayed status", async () => {
      const id = await createRequestWithEmojisDisplayed();

      const result = await repository.startVerification({
        id,
        email: "user@example.com",
      });

      expect(result).toEqual(
        expect.objectContaining({ status: "emojis_displayed" }),
      );
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({ status: "emojis_displayed" }),
      );
    });

    it("should return null without updating when the request belongs to another email", async () => {
      const id = await repository.create(newRequest);

      const result = await repository.startVerification({
        id,
        email: "other@example.com",
      });

      expect(result).toBeNull();
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({ status: "created" }),
      );
    });

    it("should return null when the request is reviewed", async () => {
      const id = await createApprovedRequest();

      expect(
        await repository.startVerification({ id, email: "user@example.com" }),
      ).toBeNull();
    });

    it("should return null when the request does not exist", async () => {
      expect(
        await repository.startVerification({
          id: "8b9e3c5a-1f2d-4e6b-9a7c-0d1e2f3a4b5c",
          email: "user@example.com",
        }),
      ).toBeNull();
    });

    it("should return null when the id is not a valid UUID", async () => {
      expect(
        await repository.startVerification({
          id: "not-a-uuid",
          email: "user@example.com",
        }),
      ).toBeNull();
    });
  });

  describe("markEmojisDisplayed", () => {
    it("should set the status of the request of the interaction whose verification started to emojis_displayed", async () => {
      const id = await repository.create(newRequest);
      await repository.startVerification({ id, email: "user@example.com" });
      advanceTime(MINUTE);

      const result = await repository.markEmojisDisplayed({
        id,
        interactionId: "interaction-id",
      });

      expect(result).toBe(true);
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({
          status: "emojis_displayed",
          updatedAt: new Date("2026-01-01T10:01:00.000Z"),
        }),
      );
    });

    it("should return false when the request belongs to another interaction", async () => {
      const id = await repository.create(newRequest);
      await repository.startVerification({ id, email: "user@example.com" });

      expect(
        await repository.markEmojisDisplayed({
          id,
          interactionId: "other-interaction-id",
        }),
      ).toBe(false);
    });

    it("should return false when the verification did not start", async () => {
      const id = await repository.create(newRequest);

      expect(
        await repository.markEmojisDisplayed({
          id,
          interactionId: "interaction-id",
        }),
      ).toBe(false);
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({ status: "created" }),
      );
    });

    it("should return false when the id is not a valid UUID", async () => {
      expect(
        await repository.markEmojisDisplayed({
          id: "not-a-uuid",
          interactionId: "interaction-id",
        }),
      ).toBe(false);
    });
  });

  describe("review", () => {
    it("should approve the reviewer's request with displayed emojis and store the given session of the reviewer", async () => {
      const id = await createRequestWithEmojisDisplayed();

      const result = await repository.review({
        id,
        email: "user@example.com",
        status: RequestStatus.APPROVED,
        reviewerSessionId: "reviewer-session-id",
      });

      expect(result).toBe(true);
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({
          status: "approved",
          reviewerSessionId: "reviewer-session-id",
        }),
      );
    });

    it("should reject the request without storing a session of the reviewer when none is given", async () => {
      const id = await createRequestWithEmojisDisplayed();

      const result = await repository.review({
        id,
        email: "user@example.com",
        status: RequestStatus.REJECTED,
      });

      expect(result).toBe(true);
      const request = await repository.findById(id);
      expect(request?.status).toBe("rejected");
      expect(request?.reviewerSessionId).toBeUndefined();
    });

    it("should return false when the request belongs to another email", async () => {
      const id = await createRequestWithEmojisDisplayed();

      expect(
        await repository.review({
          id,
          email: "other@example.com",
          status: RequestStatus.APPROVED,
          reviewerSessionId: "reviewer-session-id",
        }),
      ).toBe(false);
    });

    it("should return false when the emojis are not displayed", async () => {
      const id = await repository.create(newRequest);

      expect(
        await repository.review({
          id,
          email: "user@example.com",
          status: RequestStatus.APPROVED,
          reviewerSessionId: "reviewer-session-id",
        }),
      ).toBe(false);
    });

    it("should return false when the request expired", async () => {
      const id = await createRequestWithEmojisDisplayed();
      advanceTime(10 * MINUTE + 1);

      expect(
        await repository.review({
          id,
          email: "user@example.com",
          status: RequestStatus.APPROVED,
          reviewerSessionId: "reviewer-session-id",
        }),
      ).toBe(false);
      expect(await redis.exists(`xda-request:${id}`)).toBe(0);
    });
  });

  describe("consume", () => {
    it("should consume the approved request of the interaction, remove the session of its reviewer and return the request as it was before", async () => {
      const id = await createApprovedRequest();

      const result = await repository.consume({
        id,
        interactionId: "interaction-id",
      });

      expect(result).toEqual(
        expect.objectContaining({
          status: "approved",
          reviewerSessionId: "reviewer-session-id",
        }),
      );
      const request = await repository.findById(id);
      expect(request?.status).toBe("consumed");
      expect(request?.reviewerSessionId).toBeUndefined();
    });

    it("should consume a request only once", async () => {
      const id = await createApprovedRequest();
      await repository.consume({ id, interactionId: "interaction-id" });

      expect(
        await repository.consume({ id, interactionId: "interaction-id" }),
      ).toBeNull();
    });

    it("should return null when the request belongs to another interaction", async () => {
      const id = await createApprovedRequest();

      expect(
        await repository.consume({
          id,
          interactionId: "other-interaction-id",
        }),
      ).toBeNull();
      expect(await repository.findById(id)).toEqual(
        expect.objectContaining({ status: "approved" }),
      );
    });

    it("should return null when the id is not a valid UUID", async () => {
      expect(
        await repository.consume({
          id: "not-a-uuid",
          interactionId: "interaction-id",
        }),
      ).toBeNull();
    });
  });
});
