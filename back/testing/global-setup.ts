import { MongoMemoryReplSet } from "mongodb-memory-server";

let mongo: MongoMemoryReplSet;

export async function globalSetup() {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.TESTING_BENCH_MONGO_URI = mongo.getUri();
}

export async function globalTeardown() {
  await mongo.stop();
}
