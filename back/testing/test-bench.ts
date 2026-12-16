import CookieParser from "cookie-parser";
import { renderFile } from "ejs";
import type Redis from "ioredis";
import MockRedis from "ioredis-mock";
import { get } from "lodash";
import { MongoClient, type UpdateFilter } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Transport } from "nodemailer";
import pino from "pino";
import request, { type Agent } from "supertest";

import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";

import { ApiEntrepriseClientService } from "#libs/api-entreprise";
import { NestJsDependencyInjectionWrapper } from "#libs/common";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import { OidcClientService } from "#libs/oidc-client";
import { RedisService } from "#libs/redis";
import type { SessionConfig } from "#libs/session";
import {
  type IdentityProviderAccount,
  type IdentityProviderResponses,
  IdentityProvidersMock,
} from "#mocks/oidc-client";

import { collections } from "#seed/collections";
import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import type { CoreFcaConfig } from "#src";
import { AppModule } from "#src/app.module";
import type { AppConfig } from "#src/dto/index";
import { dropUnknownForwardedHost } from "#src/middlewares/drop-unknown-forwarded-host";
import TEST_CONFIG from "../apps/core-fca-low/.mocks/config";
import { IpGeolocationClientService } from "../libs/ip-geolocation/src/ip-geolocation-client.service";
import {
  AtServiceProvider,
  followRedirects,
  MOCK_SP_QUERY,
  type ServiceProviderQuery,
} from "./service-provider-journey";

export const COMMUNE_DE_CLAMART_SIRET = "21920023500014";

type BenchMongo = { getUri(): string; stop(): Promise<unknown> };
type BusinessEvent = { event: string; [key: string]: unknown };
type IdentityProviderDocument =
  (typeof identityProviders)[keyof typeof identityProviders];
type SentMail = { html?: string; subject: string; text?: string; to: string };
type ServiceProviderDocument =
  (typeof serviceProviders)[keyof typeof serviceProviders];

type ConfigOverrides = {
  [Section in keyof CoreFcaConfig]?: Partial<CoreFcaConfig[Section]>;
};

class TestingBenchBuilder {
  #apiEntrepriseResponses: Record<string, Response> | undefined;
  #configOverrides: ConfigOverrides[] = [];
  #identityProviderAccount: IdentityProviderAccount = {
    siret: COMMUNE_DE_CLAMART_SIRET,
  };
  #identityProviderResponses: IdentityProviderResponses = {};
  #identityProviders: IdentityProviderDocument[] = [];
  #ipGeolocationResponses: Record<string, Response> | undefined;
  #redisOfflineQueue = true;
  #serviceProviders: ServiceProviderDocument[] = [];
  #withDevelopmentSeed = false;
  #withFailingMailer = false;

  withApiEntreprise(responses: Record<string, Response>) {
    this.#apiEntrepriseResponses = responses;
    return this;
  }

  withConfig(overrides: ConfigOverrides) {
    this.#configOverrides.push(overrides);
    return this;
  }

  withDevelopmentSeed() {
    this.#withDevelopmentSeed = true;
    return this;
  }

  withFailingMailer() {
    this.#withFailingMailer = true;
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

  withIdentityProviderResponses(responses: IdentityProviderResponses) {
    this.#identityProviderResponses = responses;
    return this;
  }

  withIpGeolocation(responses: Record<string, Response>) {
    this.#ipGeolocationResponses = responses;
    return this;
  }

  withoutRedisOfflineQueue() {
    this.#redisOfflineQueue = false;
    return this;
  }

  withServiceProvider(serviceProvider: ServiceProviderDocument) {
    this.#serviceProviders.push(serviceProvider);
    return this;
  }

  async start() {
    // NOTE(douglasduteil): a MongoMemoryReplSet is required to use mongo Change Streams
    // ```
    // Unhandled error. (MongoServerError: The $changeStream stage is only supported on replica sets
    //   at Connection.sendCommand (node_modules/mongodb/src/cmap/connection.ts:559:17)
    //   ...
    // see https://www.mongodb.com/docs/v8.0/changeStreams/#availability
    const mongo = await benchMongo(process.env.TESTING_BENCH_MONGO_URI);
    let app: NestExpressApplication | undefined;
    try {
      if (this.#withDevelopmentSeed) await insertDevelopmentData(mongo);
      if (this.#identityProviders.length)
        await insertDocuments(mongo, "provider", this.#identityProviders);
      if (this.#serviceProviders.length)
        await insertDocuments(mongo, "client", this.#serviceProviders);
      const redis = new MockRedis({
        enableOfflineQueue: this.#redisOfflineQueue,
      });
      const events: BusinessEvent[] = [];
      const mails: SentMail[] = [];

      const config = withOverrides(TEST_CONFIG, this.#configOverrides);
      const configService = {
        configuration: {
          ...config,
          ApiEntreprise: {
            ...config.ApiEntreprise,
            shouldMockApi: !this.#apiEntrepriseResponses,
          },
          IpGeolocation: {
            ...config.IpGeolocation,
            shouldMockApi: !this.#ipGeolocationResponses,
          },
          Mailer: {
            ...config.Mailer,
            smtpUrl: mailCapture(mails, this.#withFailingMailer),
          },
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
      app.set("trust proxy", 1);
      const { urlPrefix, viewsPaths, fqdn, fqdnAlt } =
        configService.get<AppConfig>("App");
      app.setGlobalPrefix(urlPrefix);
      app.use(dropUnknownForwardedHost([fqdn, fqdnAlt].filter(Boolean)));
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
      if (this.#apiEntrepriseResponses)
        app.get(ApiEntrepriseClientService).fetch = apiEntrepriseFake(
          this.#apiEntrepriseResponses,
        );
      app.get(OidcClientService).fetch = new IdentityProvidersMock({
        account: this.#identityProviderAccount,
        identityProviders: [
          ...Object.values(identityProviders),
          ...this.#identityProviders,
        ],
        responses: this.#identityProviderResponses,
      }).fetch;
      if (this.#ipGeolocationResponses)
        app.get(IpGeolocationClientService).fetch = ipGeolocationFake(
          this.#ipGeolocationResponses,
        );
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

function withOverrides(
  base: CoreFcaConfig,
  overrides: ConfigOverrides[],
): CoreFcaConfig {
  const config = { ...base };
  for (const sections of overrides)
    for (const section of Object.keys(sections) as (keyof CoreFcaConfig)[])
      Object.assign(config, {
        [section]: { ...config[section], ...sections[section] },
      });
  return config;
}

async function benchMongo(sharedUri?: string): Promise<BenchMongo> {
  if (!sharedUri) {
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    return { getUri: () => replSet.getUri(), stop: () => replSet.stop() };
  }
  const url = new URL(sharedUri);
  url.pathname = randomUUID();
  const uri = url.href;
  return {
    getUri: () => uri,
    async stop() {
      const client = await MongoClient.connect(uri);
      try {
        const collections = await client.db().collections();
        await Promise.all(collections.map((collection) => collection.drop()));
      } finally {
        await client.close();
      }
    },
  };
}

function apiEntrepriseFake(responses: Record<string, Response>): typeof fetch {
  const { baseUrl, organizationSiret, token } = TEST_CONFIG.ApiEntreprise;
  return async (input) => {
    const request = new Request(input);
    const url = new URL(request.url);
    const siret = url.pathname.match(
      /^\/v3\/insee\/sirene\/etablissements\/(\d{14})$/,
    )?.[1];
    if (
      url.origin !== new URL(baseUrl).origin ||
      request.headers.get("Authorization") !== `Bearer ${token}` ||
      !url.searchParams.get("context") ||
      !url.searchParams.get("object") ||
      url.searchParams.get("recipient") !== organizationSiret ||
      !siret ||
      !(siret in responses)
    )
      throw new Error(`Unrouted API Entreprise request: ${request.url}`);
    return responses[siret].clone();
  };
}

function ipGeolocationFake(responses: Record<string, Response>): typeof fetch {
  const { accountId, baseUrl, licenseKey } = TEST_CONFIG.IpGeolocation;
  const credentials = Buffer.from(`${accountId}:${licenseKey}`).toString(
    "base64",
  );
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const ip = url.pathname.match(/^\/geoip\/v2\.1\/city\/([^/]+)$/)?.[1];
    if (
      url.origin !== new URL(baseUrl).origin ||
      request.headers.get("Authorization") !== `Basic ${credentials}` ||
      !ip ||
      !(ip in responses)
    )
      throw new Error(`Unrouted MaxMind request: ${request.url}`);
    return responses[ip].clone();
  };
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

function mailCapture(mails: SentMail[], failing: boolean): Transport {
  return {
    name: "bench",
    version: "1",
    send({ data: { html, subject, text, to }, message }, done) {
      if (failing) return done(new Error("the bench mailer is down"), null);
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
async function insertDevelopmentData(mongo: BenchMongo) {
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

async function insertDocuments(
  mongo: BenchMongo,
  collection: string,
  documents: object[],
) {
  const client = await MongoClient.connect(mongo.getUri());
  try {
    await client
      .db()
      .collection(collection)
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
    readonly mongo: BenchMongo,
    readonly redis: Redis,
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
