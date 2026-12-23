import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { mockClient, type AwsClientStub } from "aws-sdk-client-mock";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { GristClient } from "../lib/grist.ts";
import {
  IDENTITY_PROVIDER_COLUMNS,
  SERVICE_PROVIDER_COLUMNS,
} from "../publish-to-grist/grist-files.ts";
import publishToGrist from "./publish-to-grist-job.ts";

type Fields = Record<string, string>;

/** In-memory Grist document behind `fetch`, for the calls the job makes. */
function fakeGrist(tables: Record<string, Fields[]>) {
  let nextId = 1;
  const rows: Record<string, { id: number; fields: Fields }[]> = {};
  for (const [table, records] of Object.entries(tables)) {
    rows[table] = records.map((fields) => ({ id: nextId++, fields }));
  }
  const calls: string[] = [];

  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.host, "grist.example");
    assert.equal(
      (init?.headers as Record<string, string>)["Authorization"],
      "Bearer api-key",
    );
    const [, table, action] =
      /^\/api\/docs\/doc-id\/tables\/([^/]+)\/records(\/delete)?$/.exec(
        url.pathname,
      ) ?? [];
    const records = (rows[table ?? ""] ??= []);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push(`${init?.method} ${table}${action ?? ""}`);

    if (init?.method === "GET") {
      const filter = JSON.parse(url.searchParams.get("filter") ?? "{}") as {
        [k: string]: string[];
      };
      const matching = records.filter((r) =>
        Object.entries(filter).every(([k, v]) => v.includes(r.fields[k] ?? "")),
      );
      return Response.json({ records: matching });
    }
    if (action) {
      rows[table ?? ""] = records.filter((r) => !body.includes(r.id));
      return Response.json(null);
    }
    for (const { fields, require } of body.records as {
      fields: Fields;
      require: Fields;
    }[]) {
      const existing = records.find((r) =>
        Object.entries(require).every(([k, v]) => r.fields[k] === v),
      );
      if (existing) Object.assign(existing.fields, fields);
      else records.push({ id: nextId++, fields });
    }
    return Response.json(null);
  }) as typeof fetch;

  return {
    client: new GristClient(
      { domain: "grist.example", docId: "doc-id", apiKey: "api-key" },
      fetchImpl,
    ),
    calls,
    uids: (table: string) =>
      (rows[table] ?? [])
        .map((r) => `${r.fields["Reseau"]}/${r.fields["UID"]}`)
        .sort(),
    fields: (table: string, uid: string) =>
      rows[table]?.find((r) => r.fields["UID"] === uid)?.fields,
  };
}

const HOUR = 3_600_000;

const config = {
  bucketName: "private-bucket",
  identityProvidersTableId: "Fournisseurs_d_identite",
  serviceProvidersTableId: "Fournisseurs_de_Service",
  maxFileAgeMs: 48 * HOUR,
};

const NOW = new Date("2026-12-23T03:00:00.000Z");

let s3Mock: AwsClientStub<S3Client>;
let bucket: Map<string, { text: string; lastModified: Date }>;

function put(key: string, text: string, lastModified = NOW) {
  bucket.set(key, { text, lastModified });
}

function run(grist: GristClient) {
  return publishToGrist(config, {
    s3Client: new S3Client({}),
    grist,
    now: () => NOW,
  });
}

/** The only part of the S3 body stream the job uses. */
function body(text: string) {
  return { transformToString: async () => text } as never;
}

/** A CSV file the way the admin writes it (quoted when needed, CRLF). */
function csv(columns: readonly string[], rows: Fields[]): string {
  const line = (cells: string[]) =>
    cells
      .map((cell) =>
        /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell,
      )
      .join(",") + "\r\n";
  return [
    line([...columns]),
    ...rows.map((row) => line(columns.map((column) => row[column] ?? ""))),
  ].join("");
}

const RIE = { Reseau: "rie", Environnement: "production" };

const IDP_FILE = "grist/fournisseurs-d-identite_rie_production.csv";
const SP_FILE = "grist/fournisseurs-de-service_rie_production.csv";

/** Writes (overwrites) the files of the RIE production admin, at `time`. */
function adminWrites(
  idps: Fields[],
  sps: Fields[],
  time = new Date(NOW.getTime() - HOUR),
) {
  put(
    IDP_FILE,
    csv(
      IDENTITY_PROVIDER_COLUMNS,
      idps.map((idp) => ({ ...RIE, ...idp })),
    ),
    time,
  );
  put(
    SP_FILE,
    csv(
      SERVICE_PROVIDER_COLUMNS,
      sps.map((sp) => ({ ...RIE, ...sp })),
    ),
    time,
  );
}

describe("publishToGrist", () => {
  beforeEach(() => {
    bucket = new Map();
    s3Mock = mockClient(S3Client);
    s3Mock.rejects(new Error("Unexpected S3 command"));
    s3Mock.on(ListObjectsV2Command).callsFake(({ Prefix }) => ({
      Contents: [...bucket.entries()]
        .filter(([Key]) => Key.startsWith(Prefix ?? ""))
        .map(([Key, { lastModified }]) => ({
          Key,
          LastModified: lastModified,
        })),
    }));
    s3Mock.on(GetObjectCommand).callsFake(({ Key }) => ({
      Body: body(bucket.get(Key)?.text ?? ""),
    }));
    s3Mock.on(DeleteObjectCommand).callsFake(({ Key }) => {
      bucket.delete(Key);
      return {};
    });
    mock.method(console, "log", () => {});
    mock.method(console, "warn", () => {});
    mock.method(console, "error", () => {});
  });

  afterEach(() => {
    s3Mock.restore();
    mock.restoreAll();
  });

  it("replaces the rows of the network in Grist and deletes the files", async () => {
    const grist = fakeGrist({
      Fournisseurs_de_Service: [
        // other network: untouched
        { Reseau: "internet", Environnement: "production", UID: "sp-1" },
        // removed from the RIE: deleted
        { Reseau: "rie", Environnement: "production", UID: "sp-old" },
      ],
    });
    adminWrites(
      [
        {
          UID: "idp-1",
          Titre: 'Ministère, "RIE"',
          Actif: "Oui",
          Liste_des_FQDN: "a.gouv.fr\nb.gouv.fr",
        },
      ],
      [
        { UID: "sp-1", Nom: "One", Actif: "Oui", Scopes: "openid" },
        { UID: "sp-2", Nom: "Two", Accepte_le_prive: "Oui" },
      ],
    );

    await run(grist.client);

    assert.deepEqual(grist.uids("Fournisseurs_de_Service"), [
      "internet/sp-1",
      "rie/sp-1",
      "rie/sp-2",
    ]);
    assert.equal(
      grist.fields("Fournisseurs_de_Service", "sp-2")?.["Accepte_le_prive"],
      "Oui",
    );
    assert.equal(
      grist.fields("Fournisseurs_d_identite", "idp-1")?.["Titre"],
      'Ministère, "RIE"',
    );
    assert.equal(
      grist.fields("Fournisseurs_d_identite", "idp-1")?.["Liste_des_FQDN"],
      "a.gouv.fr\nb.gouv.fr",
    );
    assert.equal(bucket.size, 0);
  });

  it("writes nothing to Grist when it already matches the files", async () => {
    const grist = fakeGrist({});
    adminWrites([{ UID: "idp-1" }], [{ UID: "sp-1" }]);
    await run(grist.client);
    grist.calls.length = 0;

    adminWrites([{ UID: "idp-1" }], [{ UID: "sp-1" }]);
    await run(grist.client);

    assert.deepEqual(grist.calls.sort(), [
      "GET Fournisseurs_d_identite",
      "GET Fournisseurs_de_Service",
    ]);
  });

  it("keeps the files when Grist fails, to retry on the next run", async () => {
    adminWrites([{ UID: "idp-1" }], [{ UID: "sp-1" }]);
    const failing = new GristClient(
      { domain: "grist.example", docId: "doc-id", apiKey: "api-key" },
      (async () =>
        new Response("down", {
          status: 503,
          statusText: "Service Unavailable",
        })) as typeof fetch,
    );

    await assert.rejects(run(failing), /Service Unavailable/);
    assert.equal(bucket.size, 2);
  });

  it("refuses a file with unexpected columns", async () => {
    const grist = fakeGrist({});
    put(SP_FILE, "UID,Reseau\r\nsp-1,rie\r\n");

    await assert.rejects(run(grist.client), /Unexpected columns/);
    assert.deepEqual(grist.calls, []);
    assert.equal(bucket.size, 1);
  });

  it("does nothing when there is no file", async () => {
    const grist = fakeGrist({});
    put("fcastats_k8s-nubo11_20261209.csv", "id\r\n");

    await run(grist.client);

    assert.deepEqual(grist.calls, []);
    assert.equal(bucket.size, 1);
  });

  it("deletes without publishing a file older than the maximum age", async () => {
    const grist = fakeGrist({
      Fournisseurs_d_identite: [{ ...RIE, UID: "idp-current" }],
    });
    adminWrites(
      [{ UID: "idp-stale" }],
      [{ UID: "sp-stale" }],
      new Date(NOW.getTime() - 49 * HOUR),
    );

    await run(grist.client);

    assert.deepEqual(grist.calls, []);
    assert.deepEqual(grist.uids("Fournisseurs_d_identite"), [
      "rie/idp-current",
    ]);
    assert.equal(bucket.size, 0);
  });

  it("fails when a file is still in the bucket after its deletion", async () => {
    const grist = fakeGrist({});
    adminWrites([{ UID: "idp-1" }], [{ UID: "sp-1" }]);
    s3Mock.on(DeleteObjectCommand).resolves({});

    await assert.rejects(
      run(grist.client),
      /still in the bucket after their deletion/,
    );
  });
});
