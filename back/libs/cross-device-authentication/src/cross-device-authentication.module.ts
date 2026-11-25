import { IpGeolocationModule } from "#libs/ip-geolocation";
import { LoggerModule } from "#libs/logger";
import { MailerModule } from "#libs/mailer";
import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { CrossDeviceAuthenticationService } from "./cross-device-authentication.service";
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
  ],
  providers: [CrossDeviceAuthenticationService],
  exports: [CrossDeviceAuthenticationService],
})
export class CrossDeviceAuthenticationModule {}
