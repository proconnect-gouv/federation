import { ConfigService } from "#libs/config";
import { Injectable } from "@nestjs/common";
import ipaddr from "ipaddr.js";
import { IpGeolocationConfig } from "./dto";
import {
  IpGeolocationApiError,
  IpGeolocationNotQueryableIpError,
} from "./errors";

type LocalizedNames = { names?: { fr?: string; en?: string } };
export type CityResponse = { city?: LocalizedNames; country?: LocalizedNames };

const MOCKED_RESPONSE: CityResponse = {
  city: { names: { fr: "La Bussière" } },
  country: { names: { fr: "France" } },
};

@Injectable()
export class IpGeolocationClientService {
  fetch = globalThis.fetch;

  constructor(private readonly config: ConfigService) {}

  /**
   * @returns the error instead of throwing it, so that the caller decides how
   * to handle it. Never throws.
   */
  async findCityByIp(ip: string | undefined): Promise<CityResponse | Error> {
    const { baseUrl, accountId, licenseKey, shouldMockApi, timeoutInMs } =
      this.config.get<IpGeolocationConfig>("IpGeolocation");
    if (shouldMockApi) {
      return MOCKED_RESPONSE;
    }

    if (!this.shouldQueryMaxMind(ip)) {
      return new IpGeolocationNotQueryableIpError();
    }

    const address = ipaddr.process(ip).toString();
    const credentials = Buffer.from(`${accountId}:${licenseKey}`).toString(
      "base64",
    );

    try {
      const response = await this.fetch(
        `${baseUrl}/geoip/v2.1/city/${address}`,
        {
          headers: { Authorization: `Basic ${credentials}` },
          signal: AbortSignal.timeout(timeoutInMs),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        return new IpGeolocationApiError(
          response.status,
          body?.code,
          body?.error,
        );
      }

      return (await response.json()) as CityResponse;
    } catch (error) {
      // fetch() throws on a network error or a timeout, and json() on a body
      // that is not JSON
      return error instanceof Error ? error : new Error(String(error));
    }
  }

  private shouldQueryMaxMind(ip: string | undefined): ip is string {
    // MaxMind can only locate public addresses: skip missing or invalid ones,
    // and those of a special range (private, loopback, link-local…), which
    // ipaddr.js classifies apart from "unicast". ipaddr.process() first turns
    // an IPv4-mapped IPv6 address (::ffff:a.b.c.d) into its IPv4 address, so
    // that its range is the one of the IPv4 address.
    return (
      !!ip && ipaddr.isValid(ip) && ipaddr.process(ip).range() === "unicast"
    );
  }
}
