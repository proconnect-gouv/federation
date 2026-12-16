import { ConfigService } from "#libs/config";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { HydratedDocument, isValidObjectId, Model } from "mongoose";
import { CrossDeviceAuthenticationConfig } from "../dto";
import { NOT_REVIEWED_STATUSES, RequestStatus } from "../enums";
import { CrossDeviceAuthenticationRequest } from "../schemas";

export interface CrossDeviceAuthenticationRequestRecord {
  id: string;
  status: RequestStatus;
  emojis: string[];
  userAgent: string;
  spName: string;
  interactionId: string;
  email: string;
  location?: string | null;
  createdAt: Date;
  startedAt?: Date;
  hasEmailBeenSentSuccessfully?: boolean;
  // Session of the reviewer who approved the request, shared with the
  // requester when they continue to the service provider
  reviewerSessionId?: string;
  updatedAt: Date;
}

// Reads and writes only requests that have not expired: an expired request is
// treated as if it did not exist
@Injectable()
export class CrossDeviceAuthenticationRequestRepository {
  constructor(
    @InjectModel("CrossDeviceAuthenticationRequest")
    private model: Model<CrossDeviceAuthenticationRequest>,
    private readonly config: ConfigService,
  ) {}

  async create(params: {
    emojis: string[];
    userAgent: string;
    spName: string;
    email: string;
    interactionId: string;
    location: string | null;
  }): Promise<string> {
    const { _id } = await this.model.insertOne({
      status: RequestStatus.CREATED,
      ...params,
    });
    return _id.toString();
  }

  async setHasEmailBeenSentSuccessfully(
    id: string,
    hasEmailBeenSentSuccessfully: boolean,
  ): Promise<void> {
    await this.model.updateOne({ _id: id }, { hasEmailBeenSentSuccessfully });
  }

  async findById(
    id: string,
  ): Promise<CrossDeviceAuthenticationRequestRecord | null> {
    if (!isValidObjectId(id)) {
      return null;
    }
    const request = await this.model.findOne({
      _id: id,
      ...this.getNotExpiredFilter(),
    });
    return request && this.toRecord(request);
  }

  async findNotReviewedByEmail(
    email: string,
  ): Promise<CrossDeviceAuthenticationRequestRecord[]> {
    const requests = await this.model.find({
      status: { $in: NOT_REVIEWED_STATUSES },
      email,
      ...this.getNotExpiredFilter(),
    });
    return requests.map((request) => this.toRecord(request));
  }

  // Returns the id of the latest one
  async findLatestNotReviewed(params: {
    spName: string;
    email: string;
    interactionId: string;
  }): Promise<string | null> {
    const request = await this.model.findOne(
      {
        status: { $in: NOT_REVIEWED_STATUSES },
        spName: params.spName,
        email: params.email,
        interactionId: params.interactionId,
        ...this.getNotExpiredFilter(),
      },
      { _id: true },
      { sort: { createdAt: -1 } },
    );
    return request ? request.id : null;
  }

  // Returns the request as it was before the update, or null when no not
  // reviewed request of the reviewer matches
  async startVerification(params: {
    id: string;
    email: string;
  }): Promise<CrossDeviceAuthenticationRequestRecord | null> {
    if (!isValidObjectId(params.id)) {
      return null;
    }
    const now = new Date();
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.id,
        status: { $in: NOT_REVIEWED_STATUSES },
        email: params.email,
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
    return request && this.toRecord(request);
  }

  // Returns whether the request of the interaction whose verification started
  // was updated
  async markEmojisDisplayed(params: {
    id: string;
    interactionId: string;
  }): Promise<boolean> {
    if (!isValidObjectId(params.id)) {
      return false;
    }
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.id,
        status: RequestStatus.VERIFICATION_STARTED,
        interactionId: params.interactionId,
        ...this.getNotExpiredFilter(),
      },
      { status: RequestStatus.EMOJIS_DISPLAYED, updatedAt: new Date() },
    );
    return !!request;
  }

  // Returns whether the request of the reviewer with displayed emojis was
  // updated
  async review(params: {
    id: string;
    email: string;
    status: RequestStatus.APPROVED | RequestStatus.REJECTED;
    reviewerSessionId?: string;
  }): Promise<boolean> {
    if (!isValidObjectId(params.id)) {
      return false;
    }
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.id,
        status: RequestStatus.EMOJIS_DISPLAYED,
        email: params.email,
        ...this.getNotExpiredFilter(),
      },
      {
        status: params.status,
        updatedAt: new Date(),
        ...(params.reviewerSessionId && {
          reviewerSessionId: params.reviewerSessionId,
        }),
      },
    );
    return !!request;
  }

  // Returns the approved request of the interaction as it was before the
  // update, with the session id that the update removes: it can only be used
  // once
  async consume(params: {
    id: string;
    interactionId: string;
  }): Promise<CrossDeviceAuthenticationRequestRecord | null> {
    if (!isValidObjectId(params.id)) {
      return null;
    }
    const request = await this.model.findOneAndUpdate(
      {
        _id: params.id,
        status: RequestStatus.APPROVED,
        interactionId: params.interactionId,
        ...this.getNotExpiredFilter(),
      },
      {
        $set: { status: RequestStatus.CONSUMED, updatedAt: new Date() },
        $unset: { reviewerSessionId: "" },
      },
    );
    return request && this.toRecord(request);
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

  private toRecord(
    request: HydratedDocument<CrossDeviceAuthenticationRequest>,
  ): CrossDeviceAuthenticationRequestRecord {
    return {
      id: request.id,
      status: request.status,
      emojis: request.emojis,
      userAgent: request.userAgent,
      spName: request.spName,
      interactionId: request.interactionId,
      email: request.email,
      location: request.location,
      createdAt: request.createdAt,
      startedAt: request.startedAt,
      hasEmailBeenSentSuccessfully: request.hasEmailBeenSentSuccessfully,
      reviewerSessionId: request.reviewerSessionId,
      updatedAt: request.updatedAt,
    };
  }
}
