import { ConfigService } from "#libs/config";
import { IpGeolocationService } from "#libs/ip-geolocation";
import { LoggerService, TrackedEvent } from "#libs/logger";
import { MailerService } from "#libs/mailer";
import { RateLimiterKeyPrefix, RateLimiterService } from "#libs/rate-limiter";
import { Injectable } from "@nestjs/common";
import { AuthorizeDeviceXdaLink } from "@proconnect-gouv/proconnect.email";
import { randomInt } from "crypto";
import { CrossDeviceAuthenticationConfig, Emoji } from "./dto";
import { RequestStatus } from "./enums";
import { XdaTooManyRequests } from "./exceptions";
import { formatLocation, formatUserAgent } from "./helpers";
import { CrossDeviceAuthenticationRequestRepository } from "./repositories";

const TRACKED_EVENTS: Record<RequestStatus, TrackedEvent> = {
  [RequestStatus.CREATED]: TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_CREATED,
  [RequestStatus.VERIFICATION_STARTED]:
    TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_VERIFICATION_STARTED,
  [RequestStatus.EMOJIS_DISPLAYED]:
    TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_EMOJIS_DISPLAYED,
  [RequestStatus.APPROVED]:
    TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_APPROVED,
  [RequestStatus.REJECTED]:
    TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_REJECTED,
  [RequestStatus.CONSUMED]:
    TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_CONSUMED,
};

@Injectable()
export class CrossDeviceAuthenticationService {
  constructor(
    private readonly repository: CrossDeviceAuthenticationRequestRepository,
    private readonly config: ConfigService,
    private readonly logger: LoggerService,
    private readonly mailer: MailerService,
    private readonly ipGeolocation: IpGeolocationService,
    private readonly rateLimiter: RateLimiterService,
  ) {}

  async findOrCreateRequest(params: {
    ip: string | undefined;
    userAgent: string;
    spName: string;
    email: string;
    interactionId: string;
  }): Promise<{ id: string }> {
    const latestRecentRequestId = await this.repository.findLatestNotReviewed({
      spName: params.spName,
      email: params.email.toLowerCase(),
      interactionId: params.interactionId,
    });
    if (latestRecentRequestId) {
      return { id: latestRecentRequestId };
    }
    await this.consumeRateLimits(params.email);
    return this.createRequest(params);
  }

  async getNotReviewedRequests(email: string) {
    const result = await this.repository.findNotReviewedByEmail(
      email.toLowerCase(),
    );
    return result.map(({ id, spName, userAgent, location, createdAt }) => ({
      id,
      spName,
      device: formatUserAgent(userAgent),
      location,
      createdAt,
    }));
  }

  async getRequestForRequester(params: {
    requestId: string;
    interactionId: string;
  }) {
    if (!params.interactionId) {
      return null;
    }
    const request = await this.repository.findById(params.requestId);
    if (!request || request.interactionId !== params.interactionId) {
      return null;
    }
    return {
      status: request.status,
      emojis: this.addLabels(request.emojis),
      hasEmailBeenSentSuccessfully: request.hasEmailBeenSentSuccessfully,
      email: request.email,
    };
  }

  async getRequestForReviewer(params: { requestId: string; email: string }) {
    const request = await this.repository.findById(params.requestId);
    if (!request || request.email !== params.email.toLowerCase()) {
      return null;
    }
    return { status: request.status };
  }

  async markAsVerificationStarted(params: {
    requestId: string;
    email: string;
  }) {
    // The request as it was before the update
    const request = await this.repository.startVerification({
      id: params.requestId,
      email: params.email.toLowerCase(),
    });
    if (!request) {
      return null;
    }

    const emojis = this.addLabels(request.emojis);
    if (request.status === RequestStatus.EMOJIS_DISPLAYED) {
      return { status: RequestStatus.EMOJIS_DISPLAYED, emojis };
    }
    if (request.status === RequestStatus.CREATED) {
      this.trackStatus(params.requestId, RequestStatus.VERIFICATION_STARTED);
    }
    return { status: RequestStatus.VERIFICATION_STARTED, emojis };
  }

  async markAsEmojisDisplayed(params: {
    requestId: string;
    interactionId: string;
  }): Promise<void> {
    if (!params.interactionId) {
      return;
    }
    const isUpdated = await this.repository.markEmojisDisplayed({
      id: params.requestId,
      interactionId: params.interactionId,
    });
    if (isUpdated) {
      this.trackStatus(params.requestId, RequestStatus.EMOJIS_DISPLAYED);
    }
  }

  async review(params: {
    requestId: string;
    email: string;
    status: RequestStatus.APPROVED | RequestStatus.REJECTED;
    reviewerSessionId: string;
  }): Promise<boolean> {
    const isUpdated = await this.repository.review({
      id: params.requestId,
      email: params.email.toLowerCase(),
      status: params.status,
      // Only an approved request needs the session of its reviewer
      ...(params.status === RequestStatus.APPROVED && {
        reviewerSessionId: params.reviewerSessionId,
      }),
    });
    if (!isUpdated) {
      return false;
    }
    this.trackStatus(params.requestId, params.status);
    await this.rewardNotReviewedRequestsLimit(params.email);
    return true;
  }

  async consume(params: {
    requestId: string;
    interactionId: string;
  }): Promise<{ reviewerSessionId: string | null } | null> {
    if (!params.interactionId) {
      return null;
    }
    const request = await this.repository.consume({
      id: params.requestId,
      interactionId: params.interactionId,
    });
    if (!request) {
      return null;
    }
    this.trackStatus(params.requestId, RequestStatus.CONSUMED);

    return { reviewerSessionId: request.reviewerSessionId ?? null };
  }

  private async consumeRateLimits(email: string): Promise<void> {
    const key = email.toLowerCase();
    await this.consumeRateLimit(
      RateLimiterKeyPrefix.XDA_NOT_REVIEWED_REQUESTS,
      key,
      "xda-too-many-not-reviewed-requests",
    );
    await this.consumeRateLimit(
      RateLimiterKeyPrefix.XDA_CREATE_REQUEST,
      key,
      "xda-too-many-requests-created",
    );
  }

  private async consumeRateLimit(
    keyPrefix: RateLimiterKeyPrefix,
    key: string,
    code: string,
  ): Promise<void> {
    try {
      await this.rateLimiter.consume(keyPrefix, key);
    } catch {
      this.logger.warn({ code });
      throw new XdaTooManyRequests();
    }
  }

  private async rewardNotReviewedRequestsLimit(email: string): Promise<void> {
    await this.rateLimiter.reward(
      RateLimiterKeyPrefix.XDA_NOT_REVIEWED_REQUESTS,
      email.toLowerCase(),
    );
  }

  private async createRequest(params: {
    ip: string | undefined;
    userAgent: string;
    spName: string;
    email: string;
    interactionId: string;
  }) {
    const location = await this.getFormattedLocation(params.ip);

    const id = await this.repository.create({
      emojis: this.generateEmojis(),
      userAgent: params.userAgent,
      spName: params.spName,
      email: params.email.toLowerCase(),
      interactionId: params.interactionId,
      location,
    });
    this.trackStatus(id, RequestStatus.CREATED);

    const hasEmailBeenSentSuccessfully = await this.sendVerificationMail(
      params.email,
    );
    await this.repository.setHasEmailBeenSentSuccessfully(
      id,
      hasEmailBeenSentSuccessfully,
    );

    return { id };
  }

  private async getFormattedLocation(
    ip: string | undefined,
  ): Promise<string | null> {
    const result = await this.ipGeolocation.getLocation(ip);
    if (result instanceof Error) {
      this.logger.warn({
        code: "xda-ip-geolocation-failed",
        ipGeolocationErrorName: result.name,
        ipGeolocationError: result.message,
      });
      return null;
    }
    return formatLocation(result);
  }

  private async sendVerificationMail(email: string): Promise<boolean> {
    const { xdaLink } = this.config.get<CrossDeviceAuthenticationConfig>(
      "CrossDeviceAuthentication",
    );
    try {
      await this.mailer.sendMail({
        to: email,
        subject: "Connexion via un appareil vérifié",
        htmlContent: AuthorizeDeviceXdaLink({
          xda_link: xdaLink,
        }).toString(),
      });
      return true;
    } catch (error) {
      this.logger.error({ code: "xda-send-verification-mail-failed", error });
      return false;
    }
  }

  private trackStatus(requestId: string, status: RequestStatus): void {
    this.logger.track(TRACKED_EVENTS[status], {
      crossDeviceAuthenticationRequestId: requestId,
    });
  }

  private addLabels(symbols: string[]): Emoji[] {
    const { emojiAlphabet } = this.config.get<CrossDeviceAuthenticationConfig>(
      "CrossDeviceAuthentication",
    );
    const labels = new Map(
      emojiAlphabet.map(({ symbol, label }) => [symbol, label]),
    );

    return symbols.map((symbol) => ({ symbol, label: labels.get(symbol) }));
  }

  private generateEmojis(): string[] {
    const { emojiAlphabet, emojiCodeLength } =
      this.config.get<CrossDeviceAuthenticationConfig>(
        "CrossDeviceAuthentication",
      );

    const availableEmojis = emojiAlphabet.map(({ symbol }) => symbol);
    const selectedEmojis: string[] = [];

    for (let i = 0; i < emojiCodeLength; i++) {
      const randomIndex = randomInt(0, availableEmojis.length);
      const selectedEmoji = availableEmojis.splice(randomIndex, 1)[0];
      selectedEmojis.push(selectedEmoji);
    }

    return selectedEmojis;
  }
}
