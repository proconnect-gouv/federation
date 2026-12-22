import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable } from "@nestjs/common";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import { ConfigService } from "nestjs-config";
import { Agent as HttpAgent } from "node:http";
import { Agent as HttpsAgent } from "node:https";

/** Folder of the bucket read by the `publish-to-grist` job of `statisticat`. */
const S3_PREFIX = "grist";

/**
 * Writes the Grist CSV files to the private S3 bucket, for the networks whose
 * admin cannot reach the Internet, so neither Grist: `publish-to-grist`
 * publishes them from there.
 */
@Injectable()
export class GristS3UploaderService {
  private s3Client: S3Client | undefined;

  constructor(private readonly config: ConfigService) {}

  async upload(name: string, csv: string): Promise<void> {
    const { bucketName } = this.config.get("grist").s3;
    await this.getS3Client().send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: `${S3_PREFIX}/${name}`,
        Body: csv,
        ContentType: "text/csv",
      }),
    );
  }

  private getS3Client(): S3Client {
    if (!this.s3Client) {
      const {
        endpoint,
        region,
        forcePathStyle,
        accessKeyId,
        secretAccessKey,
        proxyUrl,
      } = this.config.get("grist").s3;
      this.s3Client = new S3Client({
        endpoint,
        region,
        forcePathStyle,
        credentials: { accessKeyId, secretAccessKey },
        // Same as statisticat: Nubo does not support the newer default checksums.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        // The edit waits for the upload: bounded so that an unreachable
        // bucket only delays it by a few seconds before the error shows.
        maxAttempts: 2,
        requestHandler: new NodeHttpHandler({
          connectionTimeout: 3_000,
          requestTimeout: 5_000,
          // Native proxy support of Node, scoped to this client: the
          // process-wide HTTP(S)_PROXY variables are left to the other calls.
          ...(proxyUrl
            ? {
                httpsAgent: new HttpsAgent({
                  keepAlive: true,
                  proxyEnv: { HTTPS_PROXY: proxyUrl },
                }),
                httpAgent: new HttpAgent({
                  keepAlive: true,
                  proxyEnv: { HTTP_PROXY: proxyUrl },
                }),
              }
            : {}),
        }),
      });
    }
    return this.s3Client;
  }
}
