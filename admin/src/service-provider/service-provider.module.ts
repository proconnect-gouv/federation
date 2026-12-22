import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { FileStorage } from "../file-storage/file-storage.mongodb.entity";
import { FileStorageService } from "../file-storage/file-storage.service";
import { GristPublisherModule } from "../grist-publisher/grist-publisher.module";
import { IdentityProviderModule } from "../identity-provider";
import { PaginationService } from "../pagination";
import { SecretManagerService } from "../utils/secret-manager.service";
import { SecretAdapter } from "../utils/secret.adapter";
import { ServiceProviderController } from "./service-provider.controller";
import { ServiceProviderFromDb } from "./service-provider.mongodb.entity";
import { ServiceProviderService } from "./service-provider.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([ServiceProviderFromDb, FileStorage], "fc-mongo"),
    IdentityProviderModule,
    GristPublisherModule,
  ],
  controllers: [ServiceProviderController],
  providers: [
    PaginationService,
    ServiceProviderService,
    SecretManagerService,
    FileStorageService,
    SecretAdapter,
  ],
})
export class ServiceProviderModule {}
