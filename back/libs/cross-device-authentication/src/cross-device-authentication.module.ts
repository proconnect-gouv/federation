import { IpGeolocationModule } from "#libs/ip-geolocation";
import { LoggerModule } from "#libs/logger";
import { MailerModule } from "#libs/mailer";
import { RateLimiterModule } from "#libs/rate-limiter";
import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { CrossDeviceAuthenticationService } from "./cross-device-authentication.service";
import { CrossDeviceAuthenticationRequestRepository } from "./repositories";
import { CrossDeviceAuthenticationRequestSchema } from "./schemas";

@Module({
  imports: [
    IpGeolocationModule,
    LoggerModule,
    MailerModule.forRoot(),
    MongooseModule.forFeature([
      {
        name: "CrossDeviceAuthenticationRequest",
        schema: CrossDeviceAuthenticationRequestSchema,
      },
    ]),
    RateLimiterModule,
  ],
  providers: [
    CrossDeviceAuthenticationRequestRepository,
    CrossDeviceAuthenticationService,
  ],
  exports: [CrossDeviceAuthenticationService],
})
export class CrossDeviceAuthenticationModule {}
