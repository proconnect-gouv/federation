import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createCipheriv, randomBytes } from "node:crypto";
import request from "supertest";
import { createApp, type EnvConfig } from "./app.ts";

function encrypt(plaintext: string, cipherPass: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherPass, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString(
    "base64",
  );
}

const CIPHER_PASS = "0123456789abcdef0123456789abcdef";

const config: EnvConfig = {
  FQDN: "localhost",
  PORT: 3000,
  STYLESHEET_URL: "https://example.com/style.css",
  IdentityProviderAdapterEnv_CLIENT_ID: "test-client-id",
  IdentityProviderAdapterEnv_CLIENT_SECRET: encrypt(
    "test-client-secret",
    CIPHER_PASS,
  ),
  IdentityProviderAdapterEnv_CLIENT_SECRET_CIPHER_PASS: CIPHER_PASS,
  IdentityProviderAdapterEnv_DISCOVERY_URL:
    "https://example.com/.well-known/openid-configuration",
  App_DATA_APIS: [],
  ACR_VALUES_FOR_2FA: "eidas1",
  OidcClient_XDA_REQUESTS_URL:
    "https://example.com/cross-device-authentication-requests",
};

const { app } = createApp(config);

describe("app", () => {
  it("livez returns ok", async () => {
    const res = await request(app).get("/livez");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: "ok" });
  });

  it("readyz returns ok", async () => {
    const res = await request(app).get("/readyz");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: "ok" });
  });

  it("GET / renders the test harness page", async () => {
    const res = await request(app).get("/");
    assert.equal(res.status, 200);
    assert.match(res.text, /example\.com\/style\.css/);
  });

  it("GET / shows the XDA requests review button", async () => {
    const res = await request(app).get("/");
    assert.match(res.text, /action="\/xda" method="get"/);
  });

  describe("GET /xda", () => {
    beforeEach(() => {
      mock.method(globalThis, "fetch", async () =>
        Response.json({
          issuer: "https://example.com",
          authorization_endpoint: "https://example.com/authorize",
        }),
      );
    });

    afterEach(() => {
      mock.restoreAll();
    });

    const getAuthorizationParams = async (path: string) => {
      const res = await request(app).get(path);
      assert.equal(res.status, 302);
      const url = new URL(res.headers.location!);
      assert.equal(url.origin + url.pathname, "https://example.com/authorize");
      return url.searchParams;
    };

    it("passes the email on as login_hint and the essential acrs on as an essential acr claim", async () => {
      const params = await getAuthorizationParams(
        "/xda?email=user%2Bxda%40example.com&essential_acrs=eidas2+eidas3",
      );

      assert.equal(params.get("login_hint"), "user+xda@example.com");
      assert.deepEqual(JSON.parse(params.get("claims")!), {
        id_token: {
          amr: null,
          acr: { essential: true, values: ["eidas2", "eidas3"] },
        },
      });
      assert.equal(
        params.get("redirect_uri"),
        "https://localhost/oidc-callback/xda-requests",
      );
    });

    it("keeps the default parameters without query params", async () => {
      const params = await getAuthorizationParams("/xda");

      assert.equal(params.has("login_hint"), false);
      assert.deepEqual(JSON.parse(params.get("claims")!), {
        id_token: { amr: null },
      });
    });
  });
});
