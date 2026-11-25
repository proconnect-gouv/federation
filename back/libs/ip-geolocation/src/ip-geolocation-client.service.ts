import { ConfigService } from "#libs/config";
import { HttpStatus, Injectable } from "@nestjs/common";
import ipaddr from "ipaddr.js";
import { IpGeolocationConfig } from "./dto";

type LocalizedNames = { names?: { fr?: string; en?: string } };
export type CityResponse = { city?: LocalizedNames; country?: LocalizedNames };

const MOCKED_RESPONSE: CityResponse = {
  city: { names: { fr: "La Bussière" } },
  country: { names: { fr: "France" } },
};

export class IpGeolocationQuotaExceededError extends Error {
  constructor() {
    super("The daily quota of queries is exhausted");
  }
}

@Injectable()
export class IpGeolocationClientService {
  constructor(private readonly config: ConfigService) {}

  async findCityByIp(ip: string | undefined): Promise<CityResponse | null> {
    const { baseUrl, accountId, licenseKey, shouldMockApi, timeoutInMs } =
      this.config.get<IpGeolocationConfig>("IpGeolocation");
    if (shouldMockApi) {
      return MOCKED_RESPONSE;
    }

    if (!this.isPublic(ip)) {
      return null;
    }

    const address = ipaddr.process(ip).toString();
    const credentials = Buffer.from(`${accountId}:${licenseKey}`).toString(
      "base64",
    );

    const response = await fetch(`${baseUrl}/geoip/v2.1/city/${address}`, {
      headers: { Authorization: `Basic ${credentials}` },
      signal: AbortSignal.timeout(timeoutInMs),
    });

    if (response.status === HttpStatus.NOT_FOUND) {
      return null;
    }
    if (response.status === HttpStatus.TOO_MANY_REQUESTS) {
      throw new IpGeolocationQuotaExceededError();
    }
    if (!response.ok) {
      throw new Error(`Unexpected HTTP status ${response.status}`);
    }

    return (await response.json()) as CityResponse;
  }

  private isPublic(ip: string | undefined): ip is string {
    return (
      !!ip && ipaddr.isValid(ip) && ipaddr.process(ip).range() === "unicast"
    );
  }
}
