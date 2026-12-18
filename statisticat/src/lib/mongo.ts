import { MongoClient } from "mongodb";
import { getOptionalEnv } from "./env.ts";

/** Same `FC_DB_*` variables and defaults as the admin, except TLS: Mongo is reached without it. */
export function createMongoClientFromEnv(): {
  client: MongoClient;
  database: string;
} {
  const user = getOptionalEnv("FC_DB_USER") ?? "fcApp";
  const password = getOptionalEnv("FC_DB_PASSWORD") ?? "pass";
  const hosts = getOptionalEnv("FC_DB_HOSTS") ?? "localhost:27017";
  const database = getOptionalEnv("FC_DB_DATABASE") ?? "fc";
  const options = getOptionalEnv("FC_DB_CONNECT_OPTIONS") ?? "";

  const url = `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${hosts}/${database}${options}`;
  return { client: new MongoClient(url), database };
}
