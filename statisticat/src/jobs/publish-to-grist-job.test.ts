import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { mockClient, type AwsClientStub } from "aws-sdk-client-mock";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { GristClient } from "../lib/grist.ts";
import extractConfiguration from "./extract-configuration-job.ts";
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

const config = {
  bucketName: "private-bucket",
  identityProvidersTableId: "Fournisseurs_d_identite",
  serviceProvidersTableId: "Fournisseurs_de_Service",
};

let s3Mock: AwsClientStub<S3Client>;
let bucket: Map<string, string>;

/** The only part of the S3 body stream the job uses. */
function body(text: string) {
  return { transformToString: async () => text } as never;
}

/** A valid identity provider document, with the given fields. */
function idp(fields: Record<string, unknown>) {
  return {
    title: "",
    active: false,
    attachedEmailDomains: [],
    siret: "",
    isRoutingEnabled: false,
    useTheHyyyperbridge: false,
    isEntraID: false,
    isMfaCompliant: false,
    ...fields,
  };
}

/** A valid service provider document, with the given fields. */
function sp(fields: Record<string, unknown>) {
  return {
    name: "",
    active: false,
    type: "public",
    redirect_uris: [],
    post_logout_redirect_uris: [],
    scopes: [],
    ...fields,
  };
}

/** Produces the files the way the RIE stack does. */
async function extract(
  day: string,
  idps: Record<string, unknown>[],
  sps: Record<string, unknown>[],
) {
  await extractConfiguration(
    {
      networkName: "rie",
      environmentName: "production",
      nuboEnv: "nubo11",
      bucketName: config.bucketName,
    },
    {
      loadDocuments: async (collection) =>
        collection === "provider" ? idps : sps,
      s3Client: new S3Client({ region: "eu-west-1" }),
      now: () => new Date(`${day}T01:00:00Z`),
    },
  );
}

describe("publishToGrist", () => {
  beforeEach(() => {
    bucket = new Map();
    s3Mock = mockClient(S3Client);
    s3Mock.rejects(new Error("Unexpected S3 command"));
    s3Mock.on(PutObjectCommand).callsFake(({ Key, Body }) => {
      bucket.set(Key, String(Body));
      return {};
    });
    s3Mock.on(ListObjectsV2Command).callsFake(({ Prefix }) => ({
      Contents: [...bucket.keys()]
        .filter((Key) => Key.startsWith(Prefix ?? ""))
        .map((Key) => ({ Key })),
    }));
    s3Mock.on(GetObjectCommand).callsFake(({ Key }) => ({
      Body: body(bucket.get(Key) ?? ""),
    }));
    s3Mock.on(DeleteObjectCommand).callsFake(({ Key }) => {
      bucket.delete(Key);
      return {};
    });
    mock.method(console, "log", () => {});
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
        // unchanged: not sent again
        {
          Reseau: "rie",
          Environnement: "production",
          UID: "sp-1",
          Nom: "Same",
          Actif: "Oui",
          Accepte_le_prive: "Non",
          Liste_des_URL_de_callback: "",
          Liste_des_URL_de_logout: "",
          Alg_ID_token: "",
          Alg_userinfo: "",
          Scopes: "openid",
          manualSort: "1",
        },
      ],
    });
    await extract(
      "2026-12-09",
      [
        idp({
          uid: "idp-1",
          title: 'Ministère, "RIE"',
          active: true,
          attachedEmailDomains: ["a.gouv.fr", "b.gouv.fr"],
        }),
      ],
      [
        sp({ key: "sp-1", name: "Same", active: true, scopes: ["openid"] }),
        sp({ key: "sp-2", name: "New", active: false, type: "private" }),
      ],
    );

    await publishToGrist(config, {
      s3Client: new S3Client({}),
      grist: grist.client,
    });

    assert.deepEqual(grist.uids("Fournisseurs_de_Service"), [
      "internet/sp-1",
      "rie/sp-1",
      "rie/sp-2",
    ]);
    assert.equal(
      grist.fields("Fournisseurs_de_Service", "sp-2")?.["Accepte_le_prive"],
      "Oui",
    );
    assert.deepEqual(grist.fields("Fournisseurs_d_identite", "idp-1"), {
      Reseau: "rie",
      Environnement: "production",
      UID: "idp-1",
      Titre: 'Ministère, "RIE"',
      Actif: "Oui",
      URL_de_decouverte: "",
      Liste_des_FQDN: "a.gouv.fr\nb.gouv.fr",
      SIRET_par_defaut: "",
      Alg_ID_token: "",
      Alg_userinfo: "",
      Routage_active: "Non",
      Adresse_e_mail_de_support: "",
      Utilisation_de_l_hyyyperbridge: "Non",
      Entra_ID: "Non",
      MFA_compliant: "Non",
      MFA_compliance_note: "",
    });
    assert.deepEqual(bucket.size, 0);
  });

  it("publishes only the latest file and deletes the older ones", async () => {
    const grist = fakeGrist({});
    const idps = [idp({ uid: "idp-1", title: "IdP" })];
    await extract("2026-12-08", idps, [sp({ key: "sp-old" })]);
    await extract("2026-12-09", idps, [sp({ key: "sp-new" })]);

    await publishToGrist(config, {
      s3Client: new S3Client({}),
      grist: grist.client,
    });

    assert.deepEqual(grist.uids("Fournisseurs_de_Service"), ["rie/sp-new"]);
    assert.equal(bucket.size, 0);
  });

  it("keeps the files when Grist fails, to retry on the next run", async () => {
    await extract("2026-12-09", [idp({ uid: "idp-1" })], [sp({ key: "sp-1" })]);
    const failing = new GristClient(
      { domain: "grist.example", docId: "doc-id", apiKey: "api-key" },
      (async () =>
        new Response("down", {
          status: 503,
          statusText: "Service Unavailable",
        })) as typeof fetch,
    );

    await assert.rejects(
      publishToGrist(config, { s3Client: new S3Client({}), grist: failing }),
      /Service Unavailable/,
    );
    assert.equal(bucket.size, 2);
  });

  it("refuses a file with unexpected columns", async () => {
    const grist = fakeGrist({});
    bucket.set(
      "grist/fournisseurs-de-service_k8s-nubo11_20261209.csv",
      "UID,Reseau\r\nsp-1,rie\r\n",
    );

    await assert.rejects(
      publishToGrist(config, {
        s3Client: new S3Client({}),
        grist: grist.client,
      }),
      /Unexpected columns/,
    );
    assert.deepEqual(grist.calls, []);
    assert.equal(bucket.size, 1);
  });

  it("does nothing when there is no file", async () => {
    const grist = fakeGrist({});
    bucket.set("fcastats_k8s-nubo11_20261209.csv", "id\r\n");

    await publishToGrist(config, {
      s3Client: new S3Client({}),
      grist: grist.client,
    });

    assert.deepEqual(grist.calls, []);
    assert.equal(bucket.size, 1);
  });
});
