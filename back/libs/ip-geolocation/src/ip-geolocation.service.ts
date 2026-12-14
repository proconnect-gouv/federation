import { Injectable } from "@nestjs/common";
import { IpLocation } from "./dto";
import { IpGeolocationUnknownLocationError } from "./errors";
import {
  CityResponse,
  IpGeolocationClientService,
} from "./ip-geolocation-client.service";

/**
 * Approximate location of an IP address, according to MaxMind.
 */
@Injectable()
export class IpGeolocationService {
  constructor(private readonly client: IpGeolocationClientService) {}

  /**
   * @returns the error instead of throwing it when the location cannot be
   * found, so that the caller decides how to handle it. Never throws.
   */
  async getLocation(ip: string | undefined): Promise<IpLocation | Error> {
    const response = await this.client.findCityByIp(ip);
    if (response instanceof Error) {
      return response;
    }

    const city = this.getName(response.city);
    const country = this.getName(response.country);

    return city || country
      ? { city, country }
      : new IpGeolocationUnknownLocationError();
  }

  private getName(place?: CityResponse["city"]): string | undefined {
    return place?.names?.fr ?? place?.names?.en;
  }
}
