import CookieParser from "cookie-parser";
import { renderFile } from "ejs";
import type Redis from "ioredis";
import MockRedis from "ioredis-mock";
import { get, merge, omit } from "lodash";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { generateKeyPairSync } from "node:crypto";
import { join } from "node:path";
import request from "supertest";

import type { DynamicModule } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { TestingModule } from "@nestjs/testing";
import { Test } from "@nestjs/testing";

import { NestJsDependencyInjectionWrapper } from "#libs/common";
import type { ConfigService } from "#libs/config";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { OidcClientService } from "#libs/oidc-client";
import { RedisService } from "#libs/redis";
import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import type { SessionConfig } from "#libs/session";
import type { IdentityProviderAnswer } from "#mocks/oidc-client";
import { IdentityProvidersMock } from "#mocks/oidc-client";

import { accountsFca } from "#seed/account-fca";
import { identityProviders } from "#seed/identity-providers";
import { resourceServers } from "#seed/resource-servers";
import { serviceProviders } from "#seed/service-providers";
import TEST_CONFIG from "../apps/core-fca-low/.mocks/config";
import { AppModule } from "../apps/core-fca-low/src/app.module";
import type { AppConfig } from "../apps/core-fca-low/src/dto";
import type { AuthorizeQuery } from "./service-provider-session";
import { ServiceProviderSession } from "./service-provider-session";

export class TestingBench {
  static async createTestBench() {
    // NOTE(douglasduteil): a MongoMemoryReplSet is required to use mongo Change Streams
    // ```
    // Unhandled error. (MongoServerError: The $changeStream stage is only supported on replica sets
    //   at Connection.sendCommand (node_modules/mongodb/src/cmap/connection.ts:559:17)
    //   ...
    // see https://www.mongodb.com/docs/v8.0/changeStreams/#availability
    const mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1 },
    });
    let moduleRef: TestingModule | undefined;
    try {
      const redis = new MockRedis();
      const configService = createConfigService(mongo.getUri());
      const appModule = AppModule.forRoot(configService as any);
      moduleRef = await compileModule({ appModule, redis });
      const app = await createApp({ appModule, configService, moduleRef });
      await seed({ app, mongoUri: mongo.getUri() });
      const identityProvidersMock = new IdentityProvidersMock(
        Object.values(identityProviders),
      );
      app.get(OidcClientService).fetch = identityProvidersMock.fetch;

      return new TestingBench(
        app,
        configService as any,
        identityProvidersMock,
        mongo,
        redis,
      );
    } catch (error) {
      try {
        await moduleRef?.close();
      } finally {
        await mongo.stop();
      }
      throw error;
    }
  }

  constructor(
    readonly app: NestExpressApplication,
    readonly config: ConfigService,
    readonly identityProvidersMock: IdentityProvidersMock,
    readonly mongo: MongoMemoryReplSet,
    readonly redis: Redis,
  ) {}

  agent() {
    return request.agent(this.app.getHttpServer());
  }

  get request() {
    return request(this.app.getHttpServer());
  }

  get identityProviders() {
    return Object.fromEntries(
      Object.entries(identityProviders).map(([name, { url }]) => [
        name,
        (answer: IdentityProviderAnswer) =>
          this.identityProvidersMock.answer(url, answer),
      ]),
    ) as {
      [Name in keyof typeof identityProviders]: (
        answer: IdentityProviderAnswer,
      ) => void;
    };
  }

  get serviceProviders() {
    return Object.fromEntries(
      Object.keys(serviceProviders).map((name) => [
        name,
        (
          query?: AuthorizeQuery,
          { browser }: { browser?: ReturnType<TestingBench["agent"]> } = {},
        ) =>
          new ServiceProviderSession(
            this,
            name as keyof typeof serviceProviders,
            query,
            browser,
          ),
      ]),
    ) as {
      [Name in keyof typeof serviceProviders]: (
        query?: AuthorizeQuery,
        options?: { browser?: ReturnType<TestingBench["agent"]> },
      ) => ServiceProviderSession;
    };
  }

  async [Symbol.asyncDispose]() {
    await this.app.close();
    await this.mongo.stop();
    this.redis.disconnect();
  }
}

function createConfigService(mongoUri: string) {
  const rs256Key = {
    ...generateKeyPairSync("rsa", {
      modulusLength: 2048,
    }).privateKey.export({ format: "jwk" }),
    alg: "RS256",
    kid: "rs256-test",
    use: "sig",
  };
  return {
    configuration: omit(
      merge({}, TEST_CONFIG, {
        Mongoose: { uri: mongoUri },
        OidcProvider: {
          jwks: { keys: [...TEST_CONFIG.OidcProvider.jwks.keys, rs256Key] },
        },
        Session: { cookieOptions: { secure: false } },
      }),
      ["Mailer.smtpUrl", "Mailer.transport"],
    ),
    get<T>(path: string): T {
      return get(this.configuration, path);
    },
  };
}

function compileModule({
  appModule,
  redis,
}: {
  appModule: DynamicModule;
  redis: Redis;
}) {
  return Test.createTestingModule({
    imports: [appModule],
  })
    .overrideProvider(RedisService)
    .useValue({
      client: redis,
      onModuleInit: () => {},
      onModuleDestroy: () => redis.disconnect(),
    })
    .compile();
}

async function createApp({
  appModule,
  configService,
  moduleRef,
}: {
  appModule: DynamicModule;
  configService: ReturnType<typeof createConfigService>;
  moduleRef: TestingModule;
}) {
  const app = moduleRef.createNestApplication<NestExpressApplication>();

  app.engine("ejs", renderFile);
  app.setViewEngine("ejs");
  const { viewsPaths } = configService.get<AppConfig>("App");
  app.set(
    "views",
    viewsPaths.map((viewsPath) => {
      return join(__dirname, "../apps/core-fca-low/src", viewsPath, "views");
    }),
  );

  const { cookieSecrets } = configService.get<SessionConfig>("Session");
  app.use(CookieParser(cookieSecrets));
  NestJsDependencyInjectionWrapper.use(app.select(appModule));

  await app.init();
  return app;
}

async function seed({
  app,
  mongoUri,
}: {
  app: NestExpressApplication;
  mongoUri: string;
}) {
  const client = await MongoClient.connect(mongoUri);
  try {
    const db = client.db();
    await db.collection("accountFca").insertMany(Object.values(accountsFca));
    await db
      .collection("client")
      .insertMany(Object.values({ ...resourceServers, ...serviceProviders }));
    await db
      .collection("provider")
      .insertMany(Object.values(identityProviders));
  } finally {
    await client.close();
  }
  await app.get(ServiceProviderAdapterMongoService).refreshCache();
  await app.get(IdentityProviderAdapterMongoService).refreshCache();
}
