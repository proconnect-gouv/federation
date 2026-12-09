import CookieParser from "cookie-parser";
import { renderFile } from "ejs";
import type Redis from "ioredis";
import MockRedis from "ioredis-mock";
import { get } from "lodash";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { join } from "node:path";
import request, { type Agent } from "supertest";

import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";

import { NestJsDependencyInjectionWrapper } from "#libs/common";
import { OidcClientService } from "#libs/oidc-client";
import { RedisService } from "#libs/redis";
import type { SessionConfig } from "#libs/session";
import {
  type IdentityProviderAccount,
  IdentityProvidersMock,
} from "#mocks/oidc-client";

import { collections } from "#seed/collections";
import { identityProviders } from "#seed/identity-providers";
import TEST_CONFIG from "../apps/core-fca-low/.mocks/config";
import { AppModule } from "../apps/core-fca-low/src/app.module";
import type { AppConfig } from "../apps/core-fca-low/src/dto";
import { AtServiceProvider, followRedirects } from "./service-provider-journey";

class TestingBenchBuilder {
  #identityProviderAccount: IdentityProviderAccount = {};
  #withDevelopmentSeed = false;

  withDevelopmentSeed() {
    this.#withDevelopmentSeed = true;
    return this;
  }

  withIdentityProviderAccount(account: IdentityProviderAccount) {
    this.#identityProviderAccount = account;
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
      const redis = new MockRedis();

      const configService = {
        configuration: {
          ...TEST_CONFIG,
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

      app.get(OidcClientService).fetch = new IdentityProvidersMock(
        Object.values(identityProviders),
        this.#identityProviderAccount,
      ).fetch;
      return new TestingBench(app, mongo, redis);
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

export class TestingBench {
  static create() {
    return new TestingBenchBuilder();
  }

  readonly agent: Agent;

  constructor(
    readonly app: NestExpressApplication,
    readonly mongo: MongoMemoryReplSet,
    private readonly redis: Redis,
  ) {
    this.agent = request.agent(app.getHttpServer());
  }

  get(path: string, query: object = {}) {
    return followRedirects({ agent: this.agent, path, query });
  }

  visitServiceProvider(query: Record<string, string>) {
    return new AtServiceProvider(this.agent, query);
  }

  async [Symbol.asyncDispose]() {
    await this.app.close();
    await this.mongo.stop();
    this.redis.disconnect();
  }
}
