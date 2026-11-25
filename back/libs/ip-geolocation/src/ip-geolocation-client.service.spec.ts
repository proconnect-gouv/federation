import { ConfigService } from "#libs/config";
import { getConfigMock } from "#mocks/config";
import { Test, TestingModule } from "@nestjs/testing";
import {
  IpGeolocationClientService,
  IpGeolocationQuotaExceededError,
} from "./ip-geolocation-client.service";

describe(IpGeolocationClientService.name, () => {
  let client: IpGeolocationClientService;

  const configServiceMock = getConfigMock();
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  const config = {
    baseUrl: "https://geoip.example.com",
    accountId: "account-id",
    licenseKey: "license-key",
    shouldMockApi: false,
    timeoutInMs: 5000,
  };
  const publicIp = "203.0.112.7";

  beforeEach(async () => {
    jest.resetAllMocks();
    global.fetch = fetchMock;
    configServiceMock.get.mockReturnValue(config);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IpGeolocationClientService,
        { provide: ConfigService, useValue: configServiceMock },
      ],
    }).compile();

    client = module.get(IpGeolocationClientService);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  const mockResponse = (body: object, status = 200) =>
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("should return the answer of the API", async () => {
    const body = { country: { names: { fr: "France" } } };
    mockResponse(body);

    const result = await client.findCityByIp(publicIp);

    expect(result).toEqual(body);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://geoip.example.com/geoip/v2.1/city/${publicIp}`,
      {
        headers: { Authorization: "Basic YWNjb3VudC1pZDpsaWNlbnNlLWtleQ==" },
        signal: expect.any(AbortSignal),
      },
    );
  });

  it("should look up the IPv4 address of an IPv4-mapped IPv6 address", async () => {
    mockResponse({});

    await client.findCityByIp(`::ffff:${publicIp}`);

    expect(fetchMock).toHaveBeenCalledWith(
      `https://geoip.example.com/geoip/v2.1/city/${publicIp}`,
      expect.anything(),
    );
  });

  it.each([
    undefined,
    "",
    "not-an-ip",
    "127.0.0.1",
    "10.0.0.1",
    "192.168.65.1",
    "::ffff:192.168.65.1",
    "169.254.1.1",
    "::1",
    "fd00::1",
  ])("should return null without calling the API for %s", async (ip) => {
    expect(await client.findCityByIp(ip)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("should return null when the address is not found", async () => {
    mockResponse({ code: "IP_ADDRESS_NOT_FOUND" }, 404);

    expect(await client.findCityByIp(publicIp)).toBeNull();
  });

  it("should throw a dedicated error when the daily quota is exceeded", async () => {
    mockResponse({ code: "TOO_MANY_REQUESTS" }, 429);

    await expect(client.findCityByIp(publicIp)).rejects.toBeInstanceOf(
      IpGeolocationQuotaExceededError,
    );
  });

  it("should throw when the API answers with an error", async () => {
    mockResponse({ code: "OUT_OF_QUERIES" }, 402);

    await expect(client.findCityByIp(publicIp)).rejects.toThrow(
      "Unexpected HTTP status 402",
    );
  });

  it("should throw when the API takes too long to answer", async () => {
    configServiceMock.get.mockReturnValue({ ...config, timeoutInMs: 1 });
    fetchMock.mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        }),
    );

    await expect(client.findCityByIp(publicIp)).rejects.toThrow();
  });

  it("should return a mocked answer for any address, without calling the API", async () => {
    configServiceMock.get.mockReturnValue({ ...config, shouldMockApi: true });

    expect(await client.findCityByIp("192.168.65.1")).toEqual({
      city: { names: { fr: "La Bussière" } },
      country: { names: { fr: "France" } },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
