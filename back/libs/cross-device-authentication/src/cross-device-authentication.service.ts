import { ConfigService } from "#libs/config";
import { LoggerService, TrackedEvent } from "#libs/logger";
import { MailerService } from "#libs/mailer";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { VerifiedDeviceLink } from "@proconnect-gouv/proconnect.email";
import { randomInt } from "crypto";
import { isEqual } from "lodash";
import { isValidObjectId, Model, Types } from "mongoose";
import { CrossDeviceAuthenticationConfig, Emoji } from "./dto";
import { NOT_REVIEWED_STATUSES, RejectionReason, RequestStatus } from "./enums";
import { formatUserAgent } from "./helpers";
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
  ) {}

  async findOrCreateRequest(params: {
    userAgent: string;
    spName: string;
    email: string;
    interactionId: string;
  }): Promise<{ _id: Types.ObjectId }> {
    const latestRecentRequest = await this.findLatestNotReviewedRequest(params);
    if (latestRecentRequest) {
      return { _id: latestRecentRequest._id };
    }
    return this.createRequest(params);
  }

  async getNotReviewedRequests(email: string) {
    const result = await this.model.find({
      status: { $in: NOT_REVIEWED_STATUSES },
      email: email.toLowerCase(),
      ...this.getNotExpiredFilter(),
    });
    return result.map(({ id, spName, userAgent, createdAt }) => ({
      id,
      spName,
      device: formatUserAgent(userAgent),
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
    return {
      status: request.status,
      rejectionReason: request.rejectionReason,
    };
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
        ...this.getHasEmojiChoicesFilter(),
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

    // Never the series of the new device alone: the reviewer has to find it
    // among the decoys
    const emojiChoices = request.emojiChoices.map((emojis) =>
      this.addLabels(emojis),
    );
    if (request.status === RequestStatus.EMOJIS_DISPLAYED) {
      return { status: RequestStatus.EMOJIS_DISPLAYED, emojiChoices };
    }
    if (request.status === RequestStatus.CREATED) {
      this.trackStatus(params.requestId, RequestStatus.VERIFICATION_STARTED);
    }
    return { status: RequestStatus.VERIFICATION_STARTED, emojiChoices };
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

  // Approves the request when the reviewer selects the series of the new
  // device, and rejects it when they select a decoy: there is no second try,
  // which would make guessing trivial
  async selectEmojis(params: {
    requestId: string;
    email: string;
    choiceIndex: number;
    reviewerSessionId: string;
  }): Promise<boolean> {
    if (!isValidObjectId(params.requestId)) {
      return false;
    }
    const filter = this.getReviewableFilter(params);
    const request = await this.model.findOne(
      { ...filter, ...this.getHasEmojiChoicesFilter() },
      { emojis: true, emojiChoices: true },
    );
    if (!request) {
      return false;
    }

    const isRightChoice = isEqual(
      request.emojiChoices[params.choiceIndex],
      request.emojis,
    );
    // The status is checked again, in case the request was reviewed meanwhile
    const reviewedRequest = await this.model.findOneAndUpdate(
      filter,
      isRightChoice
        ? {
            status: RequestStatus.APPROVED,
            updatedAt: new Date(),
            reviewerSessionId: params.reviewerSessionId,
          }
        : {
            status: RequestStatus.REJECTED,
            updatedAt: new Date(),
            rejectionReason: RejectionReason.WRONG_EMOJIS_SELECTED,
          },
    );
    if (!reviewedRequest) {
      return false;
    }
    if (isRightChoice) {
      this.trackStatus(params.requestId, RequestStatus.APPROVED);
    } else {
      this.track(
        params.requestId,
        TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_WRONG_EMOJIS_SELECTED,
      );
    }
    return true;
  }

  async reject(params: { requestId: string; email: string }): Promise<boolean> {
    if (!isValidObjectId(params.requestId)) {
      return false;
    }
    const request = await this.model.findOneAndUpdate(
      this.getReviewableFilter(params),
      {
        status: RequestStatus.REJECTED,
        updatedAt: new Date(),
        rejectionReason: RejectionReason.REJECTED_BY_REVIEWER,
      },
    );
    if (!request) {
      return false;
    }
    this.trackStatus(params.requestId, RequestStatus.REJECTED);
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

  private async createRequest(params: {
    userAgent: string;
    spName: string;
    email: string;
    interactionId: string;
  }) {
    const { _id } = await this.model.insertOne({
      status: RequestStatus.CREATED,
      ...this.generateEmojiChoices(),
      userAgent: params.userAgent,
      spName: params.spName,
      email: params.email.toLowerCase(),
      interactionId: params.interactionId,
    });
    this.trackStatus(_id.toString(), RequestStatus.CREATED);

    const hasEmailBeenSentSuccessfully = await this.sendVerificationMail(
      params.email,
    );
    await this.model.updateOne({ _id }, { hasEmailBeenSentSuccessfully });

    return { _id };
  }

  private async sendVerificationMail(email: string): Promise<boolean> {
    const { xdaLink } = this.config.get<CrossDeviceAuthenticationConfig>(
      "CrossDeviceAuthentication",
    );
    try {
      await this.mailer.sendMail({
        to: email,
        subject: "Connexion via un appareil vérifié",
        htmlContent: VerifiedDeviceLink({
          xda_link: xdaLink,
        }).toString(),
      });
      return true;
    } catch (error) {
      this.logger.error({ code: "xda-send-verification-mail-failed", error });
      return false;
    }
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

  // The request can only be reviewed once the new device displays the emojis
  private getReviewableFilter(params: { requestId: string; email: string }) {
    return {
      _id: params.requestId,
      status: RequestStatus.EMOJIS_DISPLAYED,
      email: params.email.toLowerCase(),
      ...this.getNotExpiredFilter(),
    };
  }

  // A request created before the decoys existed cannot be reviewed: it is
  // handled as not found, and the requester creates a new one
  private getHasEmojiChoicesFilter() {
    return { "emojiChoices.0": { $exists: true } };
  }

  private trackStatus(requestId: string, status: RequestStatus): void {
    this.track(requestId, TRACKED_EVENTS[status]);
  }

  private track(requestId: string, event: TrackedEvent): void {
    this.logger.track(event, {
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

  // The series of the new device, and the choices of the reviewer: that
  // series and a decoy, in a random order
  private generateEmojiChoices(): {
    emojis: string[];
    emojiChoices: string[][];
  } {
    const emojis = this.generateEmojis();
    let decoy: string[];
    do {
      decoy = this.generateEmojis();
    } while (isEqual(decoy, emojis));

    const emojiChoices =
      randomInt(0, 2) === 0 ? [emojis, decoy] : [decoy, emojis];
    return { emojis, emojiChoices };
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
