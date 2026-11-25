import { LoggerModule } from "#libs/logger";
import { Module } from "@nestjs/common";
import { IpGeolocationClientService } from "./ip-geolocation-client.service";
import { IpGeolocationService } from "./ip-geolocation.service";

@Module({
  imports: [LoggerModule],
  providers: [IpGeolocationClientService, IpGeolocationService],
  exports: [IpGeolocationService],
})
export class IpGeolocationModule {}
