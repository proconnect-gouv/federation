import { S3Client } from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import { HttpProxyAgent } from "http-proxy-agent";
import { HttpsProxyAgent } from "https-proxy-agent";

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
    ...(config.proxyUrl
      ? {
          requestHandler: new NodeHttpHandler({
            httpsAgent: new HttpsProxyAgent(config.proxyUrl),
            httpAgent: new HttpProxyAgent(config.proxyUrl),
          }),
        }
      : {}),
  });
}
