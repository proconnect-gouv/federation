import { MongooseCollectionOperationWatcherHelper } from "#libs/mongoose";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { NotificationsService } from "./notifications.service";

const repositoryMock = {
  find: jest.fn(),
  lean: jest.fn(),
  watch: jest.fn(),
  sort: jest.fn(),
};

const serviceProviderModel = getModelToken("Notifications");

describe("NotificationsService", () => {
  let service: NotificationsService;

  const now = Date.now();

  const notificationMock = [
    {
      isActive: true,
      message: "message mock",
      startDate: new Date(now - 3 * 1000), // 3 seconds ago
      stopDate: new Date(now + 60 * 1000), // in 1 minute
    },
  ];

  const findMock = {
    find: { exec: jest.fn() },
  };
  const validNotificationMock = [
    {
      isActive: true,
      message: "message mock",
      startDate: new Date(now - 3 * 1000), // 3 seconds ago
      stopDate: new Date(now + 60 * 1000), // in 60 seconds
    },
  ];

  const validNotificationMock2 = [
    {
      isActive: true,
      message: "message mock2",
      startDate: new Date(now - 2 * 1000), // 2 seconds ago
      stopDate: new Date(now + 60 * 1000), // in 60 seconds
    },
  ];

  const expiredValidNotificationMock = [
    {
      isActive: true,
      message: "Invalid mock",
      startDate: new Date(now - 60 * 1000), // 60 seconds ago
      stopDate: new Date(now - 30 * 1000), // 30 seconds ago
    },
  ];

  const mongooseCollectionOperationWatcherHelperMock = {
    connectAllWatchers: jest.fn(),
    watchWith: jest.fn(),
    watch: jest.fn(),
    operationTypeWatcher: jest.fn(),
  };

  const notValidNotificationMock = ["bad data"];

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.resetAllMocks();
    jest.restoreAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: serviceProviderModel,
          useValue: repositoryMock,
        },
        MongooseCollectionOperationWatcherHelper,
      ],
    })
      .overrideProvider(MongooseCollectionOperationWatcherHelper)
      .useValue(mongooseCollectionOperationWatcherHelperMock)
      .compile();

    service = module.get<NotificationsService>(NotificationsService);

    repositoryMock.find.mockReturnValueOnce(repositoryMock);
    repositoryMock.lean.mockResolvedValueOnce(notificationMock);
    repositoryMock.sort.mockReturnValueOnce(repositoryMock);
  });

  describe("refreshCache", () => {
    beforeEach(() => {
      // Given
      service.getList = jest.fn();
    });
    it("should call getList method with true value in param", async () => {
      // When
      await service.refreshCache();
      // Then
      expect(service.getList).toHaveBeenCalledTimes(1);
      expect(service.getList).toHaveBeenCalledWith(true);
    });
  });

  describe("getNotificationToDisplay", () => {
    it("should return first notification matching condition if present in list", async () => {
      // Given
      service["getList"] = jest
        .fn()
        .mockResolvedValueOnce([
          expiredValidNotificationMock[0],
          validNotificationMock[0],
          validNotificationMock2[0],
        ]);
      // When
      const result = await service.getNotificationToDisplay();
      // Then
      expect(result).toBe(validNotificationMock[0]);
    });

    it("should return undefined if no notification are valid", async () => {
      // Given
      service["getList"] = jest
        .fn()
        .mockResolvedValueOnce([expiredValidNotificationMock[0]]);
      // When
      const result = await service.getNotificationToDisplay();
      // Then
      expect(result).toBe(undefined);
    });
  });
});
