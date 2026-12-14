import { Test, TestingModule } from "@nestjs/testing";
import {
  IpGeolocationApiError,
  IpGeolocationUnknownLocationError,
} from "./errors";
import { IpGeolocationClientService } from "./ip-geolocation-client.service";
import { IpGeolocationService } from "./ip-geolocation.service";

describe(IpGeolocationService.name, () => {
  let service: IpGeolocationService;

  const clientMock = { findCityByIp: jest.fn() };
  const ip = "203.0.112.7";

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IpGeolocationService,
        { provide: IpGeolocationClientService, useValue: clientMock },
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

  it("should return an error when neither the city nor the country is known", async () => {
    clientMock.findCityByIp.mockResolvedValue({});

    expect(await service.getLocation(ip)).toBeInstanceOf(
      IpGeolocationUnknownLocationError,
    );
  });

  it("should return the error returned by the client", async () => {
    const error = new IpGeolocationApiError(
      429,
      "TOO_MANY_REQUESTS",
      "Too many requests.",
    );
    clientMock.findCityByIp.mockResolvedValue(error);

    expect(await service.getLocation(ip)).toBe(error);
  });
});
