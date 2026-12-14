/* istanbul ignore file */

// declarative file
import { Platform } from "../utils/instance.enum";

export type AppInstance = Platform.FCA_LOW;
export interface IConfig {
  appName: string;
  appFqdn: string;
  environment: string;
  app_root: string;
  commitUrlPrefix: string;
  currentBranch: string;
  latestCommitShortHash: string;
  latestCommitLongHash: string;
  hasRedBorder: boolean;
  cipherPass: string;
  appVersion: string;
  userTokenExpiresIn: number;
  userAuthenticationMaxAttempt: number;
  previousClientSecretLifetimeInDays: number;
  instanceFor: AppInstance;
}
