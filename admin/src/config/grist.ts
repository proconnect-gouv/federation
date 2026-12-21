export default {
  /**
   * Where the provider configurations are published, set explicitly on every
   * environment, with no default:
   * - "api": to the Grist API, skipped when GRIST_DOMAIN is not set;
   * - "s3": as CSV files to the private S3 bucket, for the networks that cannot
   *   reach the Internet, so neither Grist (RIE); the `publish-to-grist` job of
   *   statisticat publishes them.
   */
  gristPublicationTarget: process.env.GRIST_PUBLICATION_TARGET,
  gristDomain: process.env.GRIST_DOMAIN,
  gristDocId: process.env.GRIST_DOC_ID,
  gristApiKey: process.env.GRIST_API_KEY,
  gristIdentityProvidersTableId: process.env.GRIST_DOC_IDP_TABLE,
  gristServiceProvidersTableId: process.env.GRIST_DOC_SP_TABLE,
  gristNetworkName: process.env.GRIST_NETWORK_NAME,
  gristEnvironmentName: process.env.GRIST_ENVIRONMENT_NAME,
  // Same variables as statisticat for the private bucket.
  s3: {
    endpoint: process.env.PRIVATE_S3_ENDPOINT,
    region: process.env.PRIVATE_S3_REGION,
    bucketName: process.env.PRIVATE_S3_BUCKET_NAME,
    accessKeyId: process.env.PRIVATE_NETWORK_S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.PRIVATE_NETWORK_S3_SECRET_ACCESS_KEY,
    proxyUrl: process.env.PRIVATE_S3_PROXY_URL || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  },
};
