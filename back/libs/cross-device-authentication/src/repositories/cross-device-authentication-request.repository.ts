import { ConfigService } from "#libs/config";
import { RedisService } from "#libs/redis";
import { Injectable } from "@nestjs/common";
import { isUUID } from "class-validator";
import { randomUUID } from "crypto";
import { CrossDeviceAuthenticationConfig } from "../dto";
import { NOT_REVIEWED_STATUSES, RequestStatus } from "../enums";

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

const REQUEST_KEY_PREFIX = "xda-request:";
const EMAIL_INDEX_KEY_PREFIX = "xda-requests-by-email:";

// Requests expire with the Redis keys that store them: an expired request is
// treated as if it did not exist. Every write first reads the request, so that
// it never recreates an expired one without expiration
@Injectable()
export class CrossDeviceAuthenticationRequestRepository {
  constructor(
    private readonly redis: RedisService,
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
    const { maxDelayBetweenRequestCreationAndVerificationStartInMs } =
      this.getConfig();
    const id = randomUUID();
    const now = Date.now();
    const requestKey = this.getRequestKey(id);
    const emailIndexKey = this.getEmailIndexKey(params.email);

    await this.redis.client
      .multi()
      .hset(requestKey, {
        status: RequestStatus.CREATED,
        emojis: JSON.stringify(params.emojis),
        userAgent: params.userAgent,
        spName: params.spName,
        email: params.email,
        interactionId: params.interactionId,
        ...(params.location !== null && { location: params.location }),
        createdAt: now,
        updatedAt: now,
      })
      .pexpire(
        requestKey,
        maxDelayBetweenRequestCreationAndVerificationStartInMs,
      )
      .zadd(emailIndexKey, now, id)
      .pexpire(
        emailIndexKey,
        maxDelayBetweenRequestCreationAndVerificationStartInMs,
      )
      .exec();

    return id;
  }

  async setHasEmailBeenSentSuccessfully(
    id: string,
    hasEmailBeenSentSuccessfully: boolean,
  ): Promise<void> {
    if (!(await this.requestExists(id))) {
      return;
    }
    await this.redis.client.hset(this.getRequestKey(id), {
      hasEmailBeenSentSuccessfully: String(hasEmailBeenSentSuccessfully),
    });
  }

  async findById(
    id: string,
  ): Promise<CrossDeviceAuthenticationRequestRecord | null> {
    if (!isUUID(id, "4")) {
      return null;
    }
    const fields = await this.redis.client.hgetall(this.getRequestKey(id));
    return this.toRecord(id, fields);
  }

  async findNotReviewedByEmail(
    email: string,
  ): Promise<CrossDeviceAuthenticationRequestRecord[]> {
    const requests = await this.findByEmail(email);
    return requests.filter(({ status }) =>
      NOT_REVIEWED_STATUSES.includes(status),
    );
  }

  // Returns the id of the latest one
  async findLatestNotReviewed(params: {
    spName: string;
    email: string;
    interactionId: string;
  }): Promise<string | null> {
    const requests = await this.findNotReviewedByEmail(params.email);
    const latest = requests
      .filter(
        ({ spName, interactionId }) =>
          spName === params.spName && interactionId === params.interactionId,
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return latest ? latest.id : null;
  }

  // Returns the request as it was before the update, or null when no not
  // reviewed request of the reviewer matches
  async startVerification(params: {
    id: string;
    email: string;
  }): Promise<CrossDeviceAuthenticationRequestRecord | null> {
    const request = await this.findById(params.id);
    if (
      !request ||
      request.email !== params.email ||
      !NOT_REVIEWED_STATUSES.includes(request.status)
    ) {
      return null;
    }
    const now = Date.now();
    const requestKey = this.getRequestKey(params.id);
    const transaction = this.redis.client.multi().hset(requestKey, {
      // Reviewing again once the emojis are displayed keeps that status
      ...(request.status !== RequestStatus.EMOJIS_DISPLAYED && {
        status: RequestStatus.VERIFICATION_STARTED,
      }),
      updatedAt: now,
    });
    // Only the first review starts the expiration, so that reviewing again
    // does not extend the request
    if (!request.startedAt) {
      const { requestExpirationDurationInMs } = this.getConfig();
      const emailIndexKey = this.getEmailIndexKey(params.email);
      transaction
        .hset(requestKey, { startedAt: now })
        .pexpire(requestKey, requestExpirationDurationInMs);
      // The index must outlive the requests it lists
      if (
        (await this.redis.client.pttl(emailIndexKey)) <
        requestExpirationDurationInMs
      ) {
        transaction.pexpire(emailIndexKey, requestExpirationDurationInMs);
      }
    }
    await transaction.exec();
    return request;
  }

  // Returns whether the request of the interaction whose verification started
  // was updated
  async markEmojisDisplayed(params: {
    id: string;
    interactionId: string;
  }): Promise<boolean> {
    const request = await this.transition({
      id: params.id,
      owner: ["interactionId", params.interactionId],
      from: RequestStatus.VERIFICATION_STARTED,
      to: RequestStatus.EMOJIS_DISPLAYED,
    });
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
    const request = await this.transition({
      id: params.id,
      owner: ["email", params.email],
      from: RequestStatus.EMOJIS_DISPLAYED,
      to: params.status,
      ...(params.reviewerSessionId && {
        fieldsToSet: { reviewerSessionId: params.reviewerSessionId },
      }),
    });
    return !!request;
  }

  // Returns the approved request of the interaction as it was before the
  // update, with the session id that the update removes: it can only be used
  // once
  async consume(params: {
    id: string;
    interactionId: string;
  }): Promise<CrossDeviceAuthenticationRequestRecord | null> {
    return this.transition({
      id: params.id,
      owner: ["interactionId", params.interactionId],
      from: RequestStatus.APPROVED,
      to: RequestStatus.CONSUMED,
      fieldsToRemove: ["reviewerSessionId"],
    });
  }

  // Returns the request as it was before the update, or null when no request
  // of the owner with the current status matches
  private async transition(params: {
    id: string;
    owner: ["email" | "interactionId", string];
    from: RequestStatus;
    to: RequestStatus;
    fieldsToSet?: Record<string, string>;
    fieldsToRemove?: string[];
  }): Promise<CrossDeviceAuthenticationRequestRecord | null> {
    const [ownerField, owner] = params.owner;
    const request = await this.findById(params.id);
    if (
      !request ||
      request[ownerField] !== owner ||
      request.status !== params.from
    ) {
      return null;
    }
    const requestKey = this.getRequestKey(params.id);
    const transaction = this.redis.client.multi().hset(requestKey, {
      status: params.to,
      updatedAt: Date.now(),
      ...params.fieldsToSet,
    });
    if (params.fieldsToRemove) {
      transaction.hdel(requestKey, ...params.fieldsToRemove);
    }
    await transaction.exec();
    return request;
  }

  // Also removes from the index the requests that expired
  private async findByEmail(
    email: string,
  ): Promise<CrossDeviceAuthenticationRequestRecord[]> {
    const emailIndexKey = this.getEmailIndexKey(email);
    const ids = await this.redis.client.zrange(emailIndexKey, 0, -1);
    if (ids.length === 0) {
      return [];
    }

    const results = await Promise.all(
      ids.map((id) => this.redis.client.hgetall(this.getRequestKey(id))),
    );

    const requests: CrossDeviceAuthenticationRequestRecord[] = [];
    const expiredIds: string[] = [];
    ids.forEach((id, index) => {
      const request = this.toRecord(id, results[index]);
      if (request) {
        requests.push(request);
      } else {
        expiredIds.push(id);
      }
    });
    if (expiredIds.length > 0) {
      await this.redis.client.zrem(emailIndexKey, ...expiredIds);
    }
    return requests;
  }

  private toRecord(
    id: string,
    fields: Record<string, string>,
  ): CrossDeviceAuthenticationRequestRecord | null {
    if (Object.keys(fields).length === 0) {
      return null;
    }
    return {
      id,
      status: fields.status as RequestStatus,
      emojis: JSON.parse(fields.emojis),
      userAgent: fields.userAgent,
      spName: fields.spName,
      interactionId: fields.interactionId,
      email: fields.email,
      location: fields.location ?? null,
      createdAt: new Date(Number(fields.createdAt)),
      startedAt: fields.startedAt
        ? new Date(Number(fields.startedAt))
        : undefined,
      hasEmailBeenSentSuccessfully:
        fields.hasEmailBeenSentSuccessfully === undefined
          ? undefined
          : fields.hasEmailBeenSentSuccessfully === "true",
      reviewerSessionId: fields.reviewerSessionId,
      updatedAt: new Date(Number(fields.updatedAt)),
    };
  }

  // Writing to a request that expired would recreate it without expiration
  private async requestExists(id: string): Promise<boolean> {
    return (await this.redis.client.exists(this.getRequestKey(id))) === 1;
  }

  private getConfig() {
    return this.config.get<CrossDeviceAuthenticationConfig>(
      "CrossDeviceAuthentication",
    );
  }

  private getRequestKey(id: string): string {
    return `${REQUEST_KEY_PREFIX}${id}`;
  }

  private getEmailIndexKey(email: string): string {
    return `${EMAIL_INDEX_KEY_PREFIX}${email}`;
  }
}
