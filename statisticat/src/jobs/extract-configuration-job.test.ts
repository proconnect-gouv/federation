import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mockClient, type AwsClientStub } from "aws-sdk-client-mock";
import assert from "node:assert/strict";
import {
  afterEach,
  beforeEach,
  describe,
  it,
  mock,
  type Mock,
} from "node:test";
import { IDENTITY_PROVIDER_PROJECTION } from "../extract-configuration/identity-provider.ts";
import { SERVICE_PROVIDER_PROJECTION } from "../extract-configuration/service-provider.ts";
import extractConfiguration, {
  type DocumentLoader,
  type ExtractConfigurationConfig,
} from "./extract-configuration-job.ts";

const identityProvider = {
  uid: "idp-b",
  title: 'Ministère, "test"',
  active: true,
  discoveryUrl: "https://idp.example/.well-known/openid-configuration",
  attachedEmailDomains: ["a.gouv.fr", "b.gouv.fr"],
  siret: "12345678900011",
  id_token_signed_response_alg: "ES256",
  isRoutingEnabled: true,
  useTheHyyyperbridge: false,
  isEntraID: true,
  isMfaCompliant: false,
};

const serviceProvider = {
  key: "sp-1",
  name: "Service",
  active: false,
  type: "private",
  redirect_uris: ["https://sp.example/cb1", "https://sp.example/cb2"],
  post_logout_redirect_uris: ["https://sp.example/logout"],
  userinfo_signed_response_alg: "RS256",
  scopes: ["openid", "email"],
};

const config: ExtractConfigurationConfig = {
  networkName: "rie",
  environmentName: "production",
  nuboEnv: "nubo12",
  bucketName: "private-bucket",
};

/** Fake Mongo applying the projection, as the real one does. */
function fakeLoader(collections: Record<string, Record<string, unknown>[]>) {
  const calls: string[] = [];
  const loader: DocumentLoader = async (collection, projection) => {
    calls.push(collection);
    return (collections[collection] ?? []).map((doc) =>
      Object.fromEntries(
        Object.entries(doc).filter(([key]) => projection[key] === 1),
      ),
    );
  };
  return { loader, calls };
}

let s3Mock: AwsClientStub<S3Client>;
let logMock: Mock<(...args: unknown[]) => void>;

/** Everything the job logged, one entry per console.log call. */
const logged = (): string[] =>
  logMock.mock.calls.map((call) => call.arguments.join(" "));

function uploads(): Record<string, string> {
  return Object.fromEntries(
    s3Mock
      .commandCalls(PutObjectCommand)
      .map((call) => [call.args[0].input.Key, String(call.args[0].input.Body)]),
  );
}

describe("extractConfiguration", () => {
  beforeEach(() => {
    s3Mock = mockClient(S3Client);
    s3Mock.rejects(new Error("Unexpected S3 command"));
    s3Mock.on(PutObjectCommand).resolves({});
    logMock = mock.method(console, "log", () => {});
  });

  afterEach(() => {
    s3Mock.restore();
    mock.restoreAll();
  });

  it("uploads the configurations as CSV files with the Grist columns", async () => {
    const { loader, calls } = fakeLoader({
      provider: [
        { ...identityProvider, client_secret: "idp-secret" },
        {
          uid: "idp-a",
          title: "Autre",
          active: false,
          discoveryUrl: null,
          attachedEmailDomains: [],
          siret: "",
          isRoutingEnabled: false,
          useTheHyyyperbridge: false,
          isEntraID: false,
          isMfaCompliant: false,
        },
      ],
      client: [{ ...serviceProvider, client_secret: "sp-secret" }],
    });

    await extractConfiguration(config, {
      loadDocuments: loader,
      s3Client: new S3Client({ region: "eu-west-1" }),
      now: () => new Date("2026-12-09T03:00:00Z"),
    });

    assert.deepEqual(calls, ["provider", "client"]);
    assert.deepEqual(uploads(), {
      "grist/fournisseurs-d-identite_k8s-nubo12_20261209.csv":
        "Reseau,Environnement,UID,Titre,Actif,URL_de_decouverte,Liste_des_FQDN,SIRET_par_defaut,Alg_ID_token,Alg_userinfo,Routage_active,Adresse_e_mail_de_support,Utilisation_de_l_hyyyperbridge,Entra_ID,MFA_compliant,MFA_compliance_note\r\n" +
        "rie,production,idp-a,Autre,Non,,,,,,Non,,Non,Non,Non,\r\n" +
        'rie,production,idp-b,"Ministère, ""test""",Oui,https://idp.example/.well-known/openid-configuration,"a.gouv.fr\nb.gouv.fr",12345678900011,ES256,,Oui,,Non,Oui,Non,\r\n',
      "grist/fournisseurs-de-service_k8s-nubo12_20261209.csv":
        "Reseau,Environnement,UID,Nom,Actif,Accepte_le_prive,Liste_des_URL_de_callback,Liste_des_URL_de_logout,Alg_ID_token,Alg_userinfo,Scopes\r\n" +
        'rie,production,sp-1,Service,Non,Oui,"https://sp.example/cb1\nhttps://sp.example/cb2",https://sp.example/logout,,RS256,"openid, email"\r\n',
    });
  });

  it("logs a summary of each CSV to check its format", async () => {
    const { loader } = fakeLoader({
      provider: [
        identityProvider,
        { ...identityProvider, uid: "idp-c", active: false },
        { ...identityProvider, uid: "idp-d" },
      ],
      client: [serviceProvider],
    });

    await extractConfiguration(config, {
      loadDocuments: loader,
      s3Client: new S3Client({ region: "eu-west-1" }),
      now: () => new Date("2026-12-09T03:00:00Z"),
    });

    const csv =
      uploads()["grist/fournisseurs-d-identite_k8s-nubo12_20261209.csv"]!;
    const [header, ...rows] = csv.split("\r\n");
    const logs = logged();
    const start = logs.indexOf(
      `📄 CSV summary of fournisseurs-d-identite_k8s-nubo12_20261209.csv (${Buffer.byteLength(csv)} bytes):`,
    );
    assert.notEqual(start, -1, "summary logged");
    assert.deepEqual(logs.slice(start + 1, start + 8), [
      `  Header: ${header}`,
      "  Data rows: 3",
      "  Active: 2, inactive: 1",
      "  First 2 rows (line breaks shown as \\n):",
      `    ${rows[0]!.replaceAll("\n", "\\n")}`,
      `    ${rows[1]!.replaceAll("\n", "\\n")}`,
      "Sending grist/fournisseurs-d-identite_k8s-nubo12_20261209.csv to S3 bucket private-bucket",
    ]);
    assert.ok(
      logs.includes(
        "📄 CSV summary of fournisseurs-de-service_k8s-nubo12_20261209.csv (" +
          `${Buffer.byteLength(uploads()["grist/fournisseurs-de-service_k8s-nubo12_20261209.csv"]!)} bytes):`,
      ),
      "service providers summary logged",
    );
  });

  it("never reads the secrets from Mongo", () => {
    for (const projection of [
      IDENTITY_PROVIDER_PROJECTION,
      SERVICE_PROVIDER_PROJECTION,
    ]) {
      assert.ok(Object.values(projection).every((v) => v === 0 || v === 1));
      for (const field of Object.keys(projection)) {
        assert.doesNotMatch(field, /secret|password|key_?id/i);
      }
    }
  });

  it("lists every malformed document and publishes nothing", async () => {
    const { attachedEmailDomains: _, ...withoutDomains } = identityProvider;
    const { loader } = fakeLoader({
      provider: [
        identityProvider,
        { ...withoutDomains, uid: "idp-x" },
        { ...identityProvider, uid: "idp-y", active: "true" },
      ],
      client: [{ ...serviceProvider, scopes: "openid" }],
    });

    await assert.rejects(
      extractConfiguration(config, {
        loadDocuments: loader,
        s3Client: new S3Client({ region: "eu-west-1" }),
      }),
      (error: Error) => {
        const lines = error.message.split("\n");
        assert.equal(lines[0], "Malformed documents, nothing published:");
        assert.equal(lines.length, 4);
        assert.match(
          lines[1] ?? "",
          /^provider uid "idp-x": attachedEmailDomains: /,
        );
        assert.match(lines[2] ?? "", /^provider uid "idp-y": active: /);
        assert.match(lines[3] ?? "", /^client key "sp-1": scopes: /);
        return true;
      },
    );
    assert.equal(s3Mock.commandCalls(PutObjectCommand).length, 0);
  });

  it("refuses to publish an empty export", async () => {
    const { loader } = fakeLoader({ provider: [identityProvider] });

    await assert.rejects(
      extractConfiguration(config, {
        loadDocuments: loader,
        s3Client: new S3Client({ region: "eu-west-1" }),
      }),
      /No configuration found/,
    );
    assert.equal(s3Mock.commandCalls(PutObjectCommand).length, 0);
  });
});
