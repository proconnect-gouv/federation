import { Module } from "@nestjs/common";
import { GristPublisherService } from "./grist-publisher.service";
import { GristS3UploaderService } from "./grist-s3-uploader.service";

@Module({
  imports: [],
  controllers: [],
  providers: [GristPublisherService, GristS3UploaderService],
  exports: [GristPublisherService],
})
export class GristPublisherModule {}
