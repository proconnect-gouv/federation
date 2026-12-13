import CookieParser from "cookie-parser";
import { renderFile } from "ejs";
import type Redis from "ioredis";
import MockRedis from "ioredis-mock";
import { get } from "lodash";
import { MongoClient, type UpdateFilter } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { join } from "node:path";
import type { Transport } from "nodemailer";
import pino from "pino";
import request, { type Agent } from "supertest";

import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";

import { NestJsDependencyInjectionWrapper } from "#libs/common";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import { OidcClientService } from "#libs/oidc-client";
import { RedisService } from "#libs/redis";
import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import type { SessionConfig } from "#libs/session";
import {
  type IdentityProviderAccount,
  IdentityProvidersMock,
} from "#mocks/oidc-client";

import { collections } from "#seed/collections";
import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import { AppModule } from "#src/app.module";
import type { AppConfig } from "#src/dto/index";
import TEST_CONFIG from "../apps/core-fca-low/.mocks/config";
import {
  AtServiceProvider,
  followRedirects,
  MOCK_SP_QUERY,
  type ServiceProviderQuery,
} from "./service-provider-journey";

export const COMMUNE_DE_CLAMART_SIRET = "21920023500014";

type BusinessEvent = { event: string; [key: string]: unknown };
type IdentityProviderDocument =
  (typeof identityProviders)[keyof typeof identityProviders];
type SentMail = { html?: string; subject: string; text?: string; to: string };
type ServiceProviderDocument =
  (typeof serviceProviders)[keyof typeof serviceProviders];

class TestingBenchBuilder {
  #defaultIdpId = TEST_CONFIG.App.defaultIdpId;
  #identityProviderAccount: IdentityProviderAccount = {
    siret: COMMUNE_DE_CLAMART_SIRET,
  };
  #identityProviders: IdentityProviderDocument[] = [];
  #withDevelopmentSeed = false;

  withDevelopmentSeed() {
    this.#withDevelopmentSeed = true;
    return this;
  }

  withIdentityProvider(identityProvider: IdentityProviderDocument) {
    this.#identityProviders.push(identityProvider);
    return this;
  }

  withIdentityProviderAccount(account: IdentityProviderAccount) {
    this.#identityProviderAccount = account;
    return this;
  }

  withoutDefaultIdentityProvider() {
    this.#defaultIdpId = "";
    return this;
  }

  async start() {
    // NOTE(douglasduteil): a MongoMemoryReplSet is required to use mongo Change Streams
    // ```
    // Unhandled error. (MongoServerError: The $changeStream stage is only supported on replica sets
    //   at Connection.sendCommand (node_modules/mongodb/src/cmap/connection.ts:559:17)
    //   ...
    // see https://www.mongodb.com/docs/v8.0/changeStreams/#availability
    const mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1 },
    });
    let app: NestExpressApplication | undefined;
    try {
      if (this.#withDevelopmentSeed) await insertDevelopmentData(mongo);
      if (this.#identityProviders.length)
        await insertIdentityProviders(mongo, this.#identityProviders);
      const redis = new MockRedis();
      const events: BusinessEvent[] = [];
      const mails: SentMail[] = [];

      const configService = {
        configuration: {
          ...TEST_CONFIG,
          App: { ...TEST_CONFIG.App, defaultIdpId: this.#defaultIdpId },
          Mailer: { ...TEST_CONFIG.Mailer, smtpUrl: mailCapture(mails) },
          Mongoose: {
            uri: mongo.getUri(),
          },
        },
        get<T>(path: string): T {
          return get(this.configuration, path);
        },
      };

      const appModule = AppModule.forRoot(configService as any);
      const moduleRef = await Test.createTestingModule({
        imports: [appModule],
      })
        .overrideProvider(RedisService)
        .useValue({
          client: redis,
          onModuleDestroy: () => redis.disconnect(),
          onModuleInit: () => {},
        })
        .compile();

      app = moduleRef.createNestApplication<NestExpressApplication>();

      app.engine("ejs", renderFile);
      app.setViewEngine("ejs");
      const { urlPrefix, viewsPaths } = configService.get<AppConfig>("App");
      app.setGlobalPrefix(urlPrefix);
      app.set(
        "views",
        viewsPaths.map((viewsPath) => {
          return join(__dirname, viewsPath, "views");
        }),
      );

      const { cookieSecrets } = configService.get<SessionConfig>("Session");
      app.use(CookieParser(cookieSecrets));
      NestJsDependencyInjectionWrapper.use(app.select(appModule));

      await app.init();

      captureBusinessEvents(app.get(LoggerService), events);
      app.get(OidcClientService).fetch = new IdentityProvidersMock(
        [...Object.values(identityProviders), ...this.#identityProviders],
        this.#identityProviderAccount,
      ).fetch;
      return new TestingBench(app, mongo, redis, events, mails);
    } catch (error) {
      try {
        await app?.close();
      } finally {
        await mongo.stop();
      }
      throw error;
    }
  }
}

function captureBusinessEvents(logger: LoggerService, events: BusinessEvent[]) {
  const stream = logger["pino"][pino.symbols.streamSym];
  const write = stream.write.bind(stream);
  stream.write = (line: string) => {
    const entry: unknown = JSON.parse(line);
    if (
      typeof entry === "object" &&
      entry !== null &&
      "event" in entry &&
      typeof entry.event === "string"
    )
      events.push({ ...entry, event: entry.event });
    return process.env.CI ? true : write(line);
  };
}

function mailCapture(mails: SentMail[]): Transport {
  return {
    name: "bench",
    version: "1",
    send({ data: { html, subject, text, to }, message }, done) {
      mails.push({
        ...(html && { html: String(html) }),
        subject: String(subject),
        ...(text && { text: String(text) }),
        to: String(to),
      });
      done(null, {
        envelope: message.getEnvelope(),
        messageId: `<${mails.length}@bench>`,
      });
    },
  };
}

// The app warms its provider and client caches on init, so the seed goes in first.
async function insertDevelopmentData(mongo: MongoMemoryReplSet) {
  const client = await MongoClient.connect(mongo.getUri());
  try {
    const db = client.db();
    for (const [name, { entries }] of Object.entries(collections))
      await db
        .collection(name)
        .insertMany(Object.values(entries).map((entry) => ({ ...entry })));
  } finally {
    await client.close();
  }
}

async function insertIdentityProviders(
  mongo: MongoMemoryReplSet,
  documents: IdentityProviderDocument[],
) {
  const client = await MongoClient.connect(mongo.getUri());
  try {
    await client
      .db()
      .collection("provider")
      .insertMany(documents.map((document) => ({ ...document })));
  } finally {
    await client.close();
  }
}

export class TestingBench {
  static create() {
    return new TestingBenchBuilder();
  }

  readonly agent: Agent;

  constructor(
    readonly app: NestExpressApplication,
    readonly mongo: MongoMemoryReplSet,
    private readonly redis: Redis,
    readonly events: BusinessEvent[],
    readonly mails: SentMail[],
  ) {
    this.agent = this.newAgent();
  }

  get(path: string, query: object = {}) {
    return followRedirects({ agent: this.agent, path, query });
  }

  newAgent(): Agent {
    return request.agent(this.app.getHttpServer());
  }

  lastEvent(name: string) {
    return this.events.findLast(({ event }) => event === name);
  }

  async updateIdentityProvider(
    uid: string,
    update: UpdateFilter<IdentityProviderDocument>,
  ) {
    const client = await MongoClient.connect(this.mongo.getUri());
    try {
      await client
        .db()
        .collection<IdentityProviderDocument>("provider")
        .updateOne({ uid }, update);
    } finally {
      await client.close();
    }
    await this.app.get(IdentityProviderAdapterMongoService).refreshCache();
  }

  async updateServiceProvider(
    key: string,
    update: UpdateFilter<ServiceProviderDocument>,
  ) {
    const client = await MongoClient.connect(this.mongo.getUri());
    try {
      await client
        .db()
        .collection<ServiceProviderDocument>("client")
        .updateOne({ key }, update);
    } finally {
      await client.close();
    }
    await this.app.get(ServiceProviderAdapterMongoService).refreshCache();
  }

  visitServiceProvider(
    query: ServiceProviderQuery = {},
    {
      agent = this.agent,
      serviceProvider,
    }: { agent?: Agent; serviceProvider?: keyof typeof serviceProviders } = {},
  ) {
    const seed = serviceProvider && serviceProviders[serviceProvider];
    return new AtServiceProvider(agent, {
      ...MOCK_SP_QUERY,
      ...(seed && { client_id: seed.key, redirect_uri: seed.redirect_uris[0] }),
      ...query,
    });
  }

  async [Symbol.asyncDispose]() {
    await this.app.close();
    await this.mongo.stop();
    this.redis.disconnect();
  }
}
