import { S3Client } from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import { Agent as HttpAgent } from "node:http";
import { Agent as HttpsAgent } from "node:https";

export interface S3ClientConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  proxyUrl?: string | undefined;
  /**
   * Only compute/validate checksums when the API requires it. Needed by S3
   * implementations that do not support the newer default checksums (the
   * shell job used AWS_*_CHECKSUM_*=when_required for the same reason).
   */
  checksumsWhenRequired?: boolean;
}

export function createS3Client(config: S3ClientConfig): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    ...(config.checksumsWhenRequired
      ? {
          requestChecksumCalculation: "WHEN_REQUIRED",
          responseChecksumValidation: "WHEN_REQUIRED",
        }
      : {}),
    // Native proxy support of Node, scoped to this client: each bucket can
    // have its own proxy, and the other calls of the process are left alone.
    ...(config.proxyUrl
      ? {
          requestHandler: new NodeHttpHandler({
            httpsAgent: new HttpsAgent({
              keepAlive: true,
              proxyEnv: { HTTPS_PROXY: config.proxyUrl },
            }),
            httpAgent: new HttpAgent({
              keepAlive: true,
              proxyEnv: { HTTP_PROXY: config.proxyUrl },
            }),
          }),
        }
      : {}),
  });
}
