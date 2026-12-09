import type { Db } from "mongodb";

export const up = async (db: Db) => {
  await db
    .collection("provider")
    .updateMany(
      { isBlockingForUnlistedEmailDomainsEnabled: { $exists: true } },
      { $unset: { isBlockingForUnlistedEmailDomainsEnabled: "" } },
    );
};

export const down = async (db: Db) => {};
