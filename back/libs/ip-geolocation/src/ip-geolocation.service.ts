import { LoggerService } from "#libs/logger";
import { Injectable } from "@nestjs/common";
import { IpLocation } from "./dto";
import {
  CityResponse,
  IpGeolocationClientService,
  IpGeolocationQuotaExceededError,
} from "./ip-geolocation-client.service";

/**
 * Approximate location of an IP address, according to MaxMind.
 */
@Injectable()
export class IpGeolocationService {
  constructor(
    private readonly client: IpGeolocationClientService,
    private readonly logger: LoggerService,
  ) {}

  /**
   * @returns null if the location is unknown. Never throws.
   */
  async getLocation(ip: string | undefined): Promise<IpLocation | null> {
    let response: CityResponse | null;
    try {
      response = await this.client.findCityByIp(ip);
    } catch (error) {
      if (error instanceof IpGeolocationQuotaExceededError) {
        this.logger.error({ code: "ip-geolocation-quota-exceeded" });
      } else {
        this.logger.error({
          code: "ip-geolocation-error",
          ipGeolocationError: error?.message,
          ipGeolocationErrorCause: error?.cause?.code,
        });
      }
      return null;
    }

    const city = this.getName(response?.city);
    const country = this.getName(response?.country);

    return city || country ? { city, country } : null;
  }

  private getName(place?: CityResponse["city"]): string | undefined {
    return place?.names?.fr ?? place?.names?.en;
  }
}
