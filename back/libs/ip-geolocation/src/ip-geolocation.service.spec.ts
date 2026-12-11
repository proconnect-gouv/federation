import { LoggerService } from "#libs/logger";
import { getLoggerMock } from "#mocks/logger";
import { Test, TestingModule } from "@nestjs/testing";
import {
  IpGeolocationClientService,
  IpGeolocationQuotaExceededError,
} from "./ip-geolocation-client.service";
import { IpGeolocationService } from "./ip-geolocation.service";

describe(IpGeolocationService.name, () => {
  let service: IpGeolocationService;

  const clientMock = { findCityByIp: jest.fn() };
  const loggerMock = getLoggerMock();
  const ip = "203.0.112.7";

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IpGeolocationService,
        { provide: IpGeolocationClientService, useValue: clientMock },
        { provide: LoggerService, useValue: loggerMock },
      ],
    }).compile();

    service = module.get(IpGeolocationService);
  });

  it("should return the French names of the city and the country", async () => {
    clientMock.findCityByIp.mockResolvedValue({
      city: { names: { en: "London", fr: "Londres" } },
      country: { names: { en: "United Kingdom", fr: "Royaume-Uni" } },
    });

    const result = await service.getLocation(ip);

    expect(result).toEqual({ city: "Londres", country: "Royaume-Uni" });
    expect(clientMock.findCityByIp).toHaveBeenCalledWith(ip);
  });

  it("should fall back to the English name", async () => {
    clientMock.findCityByIp.mockResolvedValue({
      city: { names: { en: "Smallville" } },
      country: { names: { en: "United States", fr: "États-Unis" } },
    });

    const result = await service.getLocation(ip);

    expect(result).toEqual({ city: "Smallville", country: "États-Unis" });
  });

  it("should return the country only when the city is unknown", async () => {
    clientMock.findCityByIp.mockResolvedValue({
      country: { names: { fr: "France" } },
    });

    const result = await service.getLocation(ip);

    expect(result).toEqual({ city: undefined, country: "France" });
  });

  it.each([{}, null])(
    "should return null without logging an error when neither the city nor the country is known (%o)",
    async (response) => {
      clientMock.findCityByIp.mockResolvedValue(response);

      expect(await service.getLocation(ip)).toBeNull();
      expect(loggerMock.error).not.toHaveBeenCalled();
    },
  );

  it("should return null and log an error when the client fails", async () => {
    clientMock.findCityByIp.mockRejectedValue(
      new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }),
    );

    expect(await service.getLocation(ip)).toBeNull();
    expect(loggerMock.error).toHaveBeenCalledWith({
      code: "ip-geolocation-error",
      ipGeolocationError: "fetch failed",
      ipGeolocationErrorCause: "ECONNREFUSED",
    });
  });

  it("should return null and log a dedicated error, without the IP, when the daily quota is exceeded", async () => {
    clientMock.findCityByIp.mockRejectedValue(
      new IpGeolocationQuotaExceededError(),
    );

    expect(await service.getLocation(ip)).toBeNull();
    expect(loggerMock.error).toHaveBeenCalledTimes(1);
    expect(loggerMock.error).toHaveBeenCalledWith({
      code: "ip-geolocation-quota-exceeded",
    });
  });
});
