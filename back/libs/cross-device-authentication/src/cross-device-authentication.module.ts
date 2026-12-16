import { IpGeolocationModule } from "#libs/ip-geolocation";
import { LoggerModule } from "#libs/logger";
import { MailerModule } from "#libs/mailer";
import { RateLimiterModule } from "#libs/rate-limiter";
import { RedisModule } from "#libs/redis";
import { Module } from "@nestjs/common";
import { CrossDeviceAuthenticationService } from "./cross-device-authentication.service";
import { CrossDeviceAuthenticationRequestRepository } from "./repositories";

@Module({
  imports: [
    IpGeolocationModule,
    LoggerModule,
    MailerModule.forRoot(),
    RateLimiterModule,
    RedisModule,
  ],
  providers: [
    CrossDeviceAuthenticationRequestRepository,
    CrossDeviceAuthenticationService,
  ],
  exports: [CrossDeviceAuthenticationService],
})
export class CrossDeviceAuthenticationModule {}
