import { ConfigService } from "#libs/config";
import { IpGeolocationService } from "#libs/ip-geolocation";
import { LoggerService, TrackedEvent } from "#libs/logger";
import { MailerService } from "#libs/mailer";
import { RateLimiterKeyPrefix, RateLimiterService } from "#libs/rate-limiter";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import {
  AuthorizeDeviceXdaLink,
  NewXdaDeviceSignIn,
} from "@proconnect-gouv/proconnect.email";
import { randomInt } from "crypto";
import { isValidObjectId, Model, Types } from "mongoose";
import { CrossDeviceAuthenticationConfig, Emoji } from "./dto";
import { NOT_REVIEWED_STATUSES, RequestStatus } from "./enums";
import { XdaTooManyRequests } from "./exceptions";
import { formatLocation, formatUserAgent } from "./helpers";
import { CrossDeviceAuthenticationRequest } from "./schemas";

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
    @InjectModel("CrossDeviceAuthenticationRequest")
    private model: Model<CrossDeviceAuthenticationRequest>,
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
    essentialAcrs?: string;
  }): Promise<{ _id: Types.ObjectId }> {
    const latestRecentRequest = await this.findLatestNotReviewedRequest(params);
    if (latestRecentRequest) {
      return { _id: latestRecentRequest._id };
    }
    await this.consumeRateLimits(params.email);
    return this.createRequest(params);
  }

  async getNotReviewedRequests(email: string) {
    const result = await this.model.find({
      status: { $in: NOT_REVIEWED_STATUSES },
      email: email.toLowerCase(),
      ...this.getNotExpiredFilter(),
    });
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
    if (!isValidObjectId(params.requestId) || !params.interactionId) {
      return null;
    }
    const request = await this.model.findOne({
      _id: params.requestId,
      interactionId: params.interactionId,
      ...this.getNotExpiredFilter(),
    });
    if (!request) {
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
    if (!isValidObjectId(params.requestId)) {
      return null;
    }
    const request = await this.model.findOne({
      _id: params.requestId,
      email: params.email.toLowerCase(),
      ...this.getNotExpiredFilter(),
    });
    if (!request) {
      return null;
    }
    return { status: request.status };
  }

  async markAsVerificationStarted(params: {
    requestId: string;
    email: string;
  }) {
    if (!isValidObjectId(params.requestId)) {
      return null;
    }
    const now = new Date();
    // The request as it was before the update
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.requestId,
        status: { $in: NOT_REVIEWED_STATUSES },
        email: params.email.toLowerCase(),
        ...this.getNotExpiredFilter(),
      },
      [
        {
          $set: {
            // Reviewing again once the emojis are displayed keeps that status
            status: {
              $cond: [
                { $eq: ["$status", RequestStatus.EMOJIS_DISPLAYED] },
                "$status",
                RequestStatus.VERIFICATION_STARTED,
              ],
            },
            updatedAt: now,
            // Keeps the first value, so that reviewing again does not extend the request
            startedAt: { $ifNull: ["$startedAt", now] },
          },
        },
      ],
      { updatePipeline: true },
    );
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
    if (!isValidObjectId(params.requestId) || !params.interactionId) {
      return;
    }
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.requestId,
        status: RequestStatus.VERIFICATION_STARTED,
        interactionId: params.interactionId,
        ...this.getNotExpiredFilter(),
      },
      { status: RequestStatus.EMOJIS_DISPLAYED, updatedAt: new Date() },
    );
    if (request) {
      this.trackStatus(params.requestId, RequestStatus.EMOJIS_DISPLAYED);
    }
  }

  async review(params: {
    requestId: string;
    email: string;
    status: RequestStatus.APPROVED | RequestStatus.REJECTED;
    reviewerSessionId: string;
  }): Promise<boolean> {
    if (!isValidObjectId(params.requestId)) {
      return false;
    }
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.requestId,
        status: RequestStatus.EMOJIS_DISPLAYED,
        email: params.email.toLowerCase(),
        ...this.getNotExpiredFilter(),
      },
      {
        status: params.status,
        updatedAt: new Date(),
        // Only an approved request needs the session of its reviewer
        ...(params.status === RequestStatus.APPROVED && {
          reviewerSessionId: params.reviewerSessionId,
        }),
      },
    );
    if (!request) {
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
    if (!isValidObjectId(params.requestId) || !params.interactionId) {
      return null;
    }
    // The request as it was before the update, with the session id that the
    // update removes: it can only be used once
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.requestId,
        status: RequestStatus.APPROVED,
        interactionId: params.interactionId,
        ...this.getNotExpiredFilter(),
      },
      {
        $set: { status: RequestStatus.CONSUMED, updatedAt: new Date() },
        $unset: { reviewerSessionId: "" },
      },
    );
    if (!request) {
      return null;
    }
    this.trackStatus(params.requestId, RequestStatus.CONSUMED);

    return { reviewerSessionId: request.reviewerSessionId ?? null };
  }

  // Warns the user, who can contact the support if they did not verify the
  // device themselves. A failure must not prevent the user from logging in.
  async sendNewDeviceSignInMail(params: {
    email: string;
    spName: string;
  }): Promise<void> {
    const { newDeviceSignInSupportLink } =
      this.config.get<CrossDeviceAuthenticationConfig>(
        "CrossDeviceAuthentication",
      );
    try {
      await this.mailer.sendMail({
        to: params.email,
        subject: "Nouvel appareil vérifié sur ProConnect",
        htmlContent: NewXdaDeviceSignIn({
          sp_name: params.spName,
          support_link: newDeviceSignInSupportLink,
        }).toString(),
      });
    } catch (error) {
      this.logger.error({
        code: "xda-send-new-device-sign-in-mail-failed",
        error,
      });
    }
  }

  private async findLatestNotReviewedRequest(params: {
    spName: string;
    email: string;
    interactionId: string;
  }) {
    return this.model.findOne(
      {
        status: { $in: NOT_REVIEWED_STATUSES },
        spName: params.spName,
        email: params.email.toLowerCase(),
        interactionId: params.interactionId,
        ...this.getNotExpiredFilter(),
      },
      { _id: true },
      { sort: { createdAt: -1 } },
    );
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
    essentialAcrs?: string;
  }) {
    const location = await this.getFormattedLocation(params.ip);

    const { _id } = await this.model.insertOne({
      status: RequestStatus.CREATED,
      emojis: this.generateEmojis(),
      userAgent: params.userAgent,
      spName: params.spName,
      email: params.email.toLowerCase(),
      interactionId: params.interactionId,
      location,
    });
    this.trackStatus(_id.toString(), RequestStatus.CREATED);

    const hasEmailBeenSentSuccessfully = await this.sendVerificationMail(
      params.email,
      params.essentialAcrs,
    );
    await this.model.updateOne({ _id }, { hasEmailBeenSentSuccessfully });

    return { _id };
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

  private async sendVerificationMail(
    email: string,
    essentialAcrs: string | undefined,
  ): Promise<boolean> {
    try {
      await this.mailer.sendMail({
        to: email,
        subject: "Connexion via un appareil vérifié",
        htmlContent: AuthorizeDeviceXdaLink({
          xda_link: this.buildXdaLink(email, essentialAcrs),
        }).toString(),
      });
      return true;
    } catch (error) {
      this.logger.error({ code: "xda-send-verification-mail-failed", error });
      return false;
    }
  }

  // The service provider behind the link passes these on to ProConnect, so
  // that the reviewer logs in with the same email and the same essential acrs
  private buildXdaLink(email: string, essentialAcrs: string | undefined) {
    const { xdaLink } = this.config.get<CrossDeviceAuthenticationConfig>(
      "CrossDeviceAuthentication",
    );
    const url = new URL(xdaLink);
    url.searchParams.set("email", email);
    if (essentialAcrs) {
      url.searchParams.set("essential_acrs", essentialAcrs);
    }
    return url.toString();
  }

  private getNotExpiredFilter() {
    const {
      requestExpirationDurationInMs,
      maxDelayBetweenRequestCreationAndVerificationStartInMs,
    } = this.config.get<CrossDeviceAuthenticationConfig>(
      "CrossDeviceAuthentication",
    );
    const now = Date.now();
    return {
      $or: [
        {
          status: RequestStatus.CREATED,
          createdAt: {
            $gt: new Date(
              now - maxDelayBetweenRequestCreationAndVerificationStartInMs,
            ),
          },
        },
        {
          status: { $ne: RequestStatus.CREATED },
          startedAt: { $gt: new Date(now - requestExpirationDurationInMs) },
        },
      ],
    };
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
