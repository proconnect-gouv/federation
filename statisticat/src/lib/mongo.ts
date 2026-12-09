import { MongoClient } from "mongodb";
import { getOptionalEnv } from "./env.ts";

/** Same `FC_DB_*` variables and defaults as the admin. */
export function createMongoClientFromEnv(): {
  client: MongoClient;
  database: string;
} {
  const user = getOptionalEnv("FC_DB_USER") ?? "fcApp";
  const password = getOptionalEnv("FC_DB_PASSWORD") ?? "pass";
  const hosts = getOptionalEnv("FC_DB_HOSTS") ?? "localhost:27017";
  const database = getOptionalEnv("FC_DB_DATABASE") ?? "fc";
  const options = getOptionalEnv("FC_DB_CONNECT_OPTIONS") ?? "";
  const tls = getOptionalEnv("FC_DB_TLS") === "true";
  const tlsCAFile = getOptionalEnv("FC_DB_TLS_CA_FILE");

  const url = `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${hosts}/${database}${options}`;
  const client = new MongoClient(url, {
    tls,
    tlsAllowInvalidCertificates: tls,
    ...(tlsCAFile ? { tlsCAFile } : {}),
  });
  return { client, database };
}
