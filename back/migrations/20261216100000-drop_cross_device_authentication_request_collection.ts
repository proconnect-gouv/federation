import type { Db } from "mongodb";

// The cross-device authentication requests are now stored in Redis
export const up = async (db: Db) => {
  const collections = await db
    .listCollections({ name: "crossDeviceAuthenticationRequest" })
    .toArray();
  if (collections.length > 0) {
    await db.dropCollection("crossDeviceAuthenticationRequest");
  }
};

export const down = async (db: Db) => {};
