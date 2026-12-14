import { ConfigService } from "#libs/config";
import { getConfigMock } from "#mocks/config";
import { Test, TestingModule } from "@nestjs/testing";
import {
  IpGeolocationApiError,
  IpGeolocationNotQueryableIpError,
} from "./errors";
import { IpGeolocationClientService } from "./ip-geolocation-client.service";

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
  ])("should return an error without calling the API for %s", async (ip) => {
    expect(await client.findCityByIp(ip)).toBeInstanceOf(
      IpGeolocationNotQueryableIpError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [402, "OUT_OF_QUERIES", "You are out of queries."],
    [404, "IP_ADDRESS_NOT_FOUND", "The address is not in the database."],
    [429, "TOO_MANY_REQUESTS", "Too many requests."],
  ])(
    "should return an API error forwarding the status and the body of a %i answer",
    async (status, code, message) => {
      mockResponse({ code, error: message }, status);

      const error = await client.findCityByIp(publicIp);

      expect(error).toBeInstanceOf(IpGeolocationApiError);
      expect(error).toMatchObject({ status, code, message });
    },
  );

  it("should return an API error with the status when the error body is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("Bad Gateway", { status: 502 }));

    const error = await client.findCityByIp(publicIp);

    expect(error).toBeInstanceOf(IpGeolocationApiError);
    expect(error).toMatchObject({
      status: 502,
      code: undefined,
      message: "Unexpected HTTP status 502",
    });
  });

  it("should return an error when the API takes too long to answer", async () => {
    configServiceMock.get.mockReturnValue({ ...config, timeoutInMs: 1 });
    fetchMock.mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        }),
    );

    const error = await client.findCityByIp(publicIp);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/timeout/);
  });

  it("should return the error of a failed request instead of throwing it", async () => {
    const error = new TypeError("fetch failed");
    fetchMock.mockRejectedValue(error);

    expect(await client.findCityByIp(publicIp)).toBe(error);
  });

  it("should return an error when a successful answer is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("not JSON", { status: 200 }));

    const error = await client.findCityByIp(publicIp);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/JSON/);
  });

  it("should wrap in an error what the request throws when it is not an error", async () => {
    fetchMock.mockRejectedValue("boom");

    const error = await client.findCityByIp(publicIp);

    expect(error).toBeInstanceOf(Error);
    expect(error).toHaveProperty("message", "boom");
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
