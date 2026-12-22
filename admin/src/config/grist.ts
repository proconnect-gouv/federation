const gristConfig = {
  // Publication to the Grist API, enabled when GRIST_DOMAIN is set.
  gristDomain: process.env.GRIST_DOMAIN,
  gristDocId: process.env.GRIST_DOC_ID,
  gristApiKey: process.env.GRIST_API_KEY,
  gristIdentityProvidersTableId: process.env.GRIST_DOC_IDP_TABLE,
  gristServiceProvidersTableId: process.env.GRIST_DOC_SP_TABLE,
  gristNetworkName: process.env.GRIST_NETWORK_NAME,
  gristEnvironmentName: process.env.GRIST_ENVIRONMENT_NAME,
  /**
   * Publication as CSV files to the private S3 bucket, for the networks that
   * cannot reach the Internet, so neither Grist (RIE): the `publish-to-grist`
   * job of statisticat publishes them. Replaces the Grist API one when both
   * are enabled.
   */
  gristS3PublicationEnabled:
    process.env.GRIST_S3_PUBLICATION_ENABLED === "true",
  // Same variables as statisticat for the private bucket.
  s3: {
    endpoint: process.env.PRIVATE_S3_ENDPOINT,
    region: process.env.PRIVATE_S3_REGION,
    bucketName: process.env.PRIVATE_S3_BUCKET_NAME,
    accessKeyId: process.env.PRIVATE_NETWORK_S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.PRIVATE_NETWORK_S3_SECRET_ACCESS_KEY,
    proxyUrl: process.env.PRIVATE_S3_PROXY_URL,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  },
};

export type GristConfig = typeof gristConfig;

export default gristConfig;
