import * as jose from "jose";

interface MockedIdentityProvider {
  clientID: string;
  id_token_signed_response_alg: string;
  url: string;
  userinfo_signed_response_alg: string;
}

export interface IdentityProviderAnswer {
  account?: IdentityProviderAccount;
  acr?: string;
  amr?: string[];
  idTokenClaims?: Record<string, unknown>;
}

export type IdentityProviderResponses = Partial<
  Record<"openid-configuration" | "token" | "userinfo", () => Response>
>;

export type IdentityProviderAccount = Record<
  string,
  boolean | string | undefined
>;

interface Login {
  account?: IdentityProviderAccount;
  acr?: string;
  amr?: string[];
  idTokenClaims?: Record<string, unknown>;
  loginHint: string;
  nonce: string;
}

const issuerOf = (idp: MockedIdentityProvider) => idp.url.replace(/\/$/, "");

export function loginAtIdentityProvider(
  authorizationUrl: string,
  answer: IdentityProviderAnswer,
) {
  const url = new URL(authorizationUrl);
  const requested = JSON.parse(url.searchParams.get("claims") ?? "{}").id_token
    ?.acr;
  const {
    account,
    acr = requested?.value ||
      requested?.values?.[0] ||
      url.searchParams.get("acr_values")?.split(" ")[0],
    amr,
    idTokenClaims,
  } = answer;
  const login: Login = {
    account,
    acr,
    amr,
    idTokenClaims,
    loginHint: url.searchParams.get("login_hint"),
    nonce: url.searchParams.get("nonce"),
  };
  return {
    code: Buffer.from(JSON.stringify(login)).toString("base64url"),
    state: url.searchParams.get("state"),
  };
}

export function logoutAtIdentityProvider(endSessionUrl: string) {
  const url = new URL(endSessionUrl);
  const redirect = new URL(url.searchParams.get("post_logout_redirect_uri"));
  const state = url.searchParams.get("state");
  if (state) redirect.searchParams.set("state", state);
  return redirect;
}

function loginOf(code: string): Login | undefined {
  try {
    return JSON.parse(Buffer.from(code, "base64url").toString());
  } catch {
    return undefined;
  }
}

export class IdentityProvidersMock {
  readonly #keys = new Map<string, jose.JWK.Key>();

  readonly #account: IdentityProviderAccount;
  readonly #identityProviders: MockedIdentityProvider[];
  readonly #responses: IdentityProviderResponses;
  readonly #unrouted: string[] | undefined;

  constructor({
    account,
    identityProviders,
    responses = {},
    unrouted,
  }: {
    account: IdentityProviderAccount;
    identityProviders: MockedIdentityProvider[];
    responses?: IdentityProviderResponses;
    unrouted?: string[];
  }) {
    this.#account = account;
    this.#identityProviders = identityProviders;
    this.#responses = responses;
    this.#unrouted = unrouted;
  }

  fetch = async (
    _useTheHyyyperbridge: boolean,
    input: string | URL | Request,
    options: RequestInit = {},
  ): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method =
      options.method ?? (input instanceof Request ? input.method : "GET");
    const idp = this.#identityProviders.find(
      (candidate) => new URL(candidate.url).origin === url.origin,
    );
    if (!idp)
      throw this.#unroutedError(method, url, "unknown identity provider");
    const endpoint = (name: string) => `${issuerOf(idp)}/${name}`;
    const json = (body: object, status = 200) =>
      new Response(JSON.stringify(body), {
        headers: { "content-type": "application/json" },
        status,
      });
    const name = url.pathname.split("/").pop();

    const respond = Object.entries(this.#responses).find(
      ([endpoint]) => endpoint === name,
    )?.[1];
    if (respond) return respond();

    switch (name) {
      case "openid-configuration":
        return json({
          authorization_endpoint: endpoint("authorize"),
          end_session_endpoint: endpoint("session/end"),
          id_token_signing_alg_values_supported: [
            idp.id_token_signed_response_alg,
          ],
          issuer: issuerOf(idp),
          jwks_uri: endpoint("jwks"),
          token_endpoint: endpoint("token"),
          userinfo_endpoint: endpoint("userinfo"),
          userinfo_signing_alg_values_supported: [
            idp.userinfo_signed_response_alg,
          ].filter(Boolean),
        });
      case "jwks":
        return json({
          keys: [
            ...new Set([
              idp.id_token_signed_response_alg,
              idp.userinfo_signed_response_alg,
            ]),
          ]
            .filter(Boolean)
            .map((alg) => this.#key(idp, alg).toJWK()),
        });
      case "token": {
        const code = new URLSearchParams(String(options.body)).get("code");
        const login = loginOf(code);
        if (!login) return json({ error: "invalid_grant" }, 400);
        const { acr, amr, idTokenClaims, nonce } = login;
        return json({
          access_token: code,
          expires_in: 3600,
          id_token: this.#sign(idp, idp.id_token_signed_response_alg, {
            acr,
            amr,
            nonce,
            sub: this.#accountOf(login).sub,
            ...idTokenClaims,
          }),
          token_type: "Bearer",
        });
      }
      case "userinfo": {
        const code = new Headers(options.headers)
          .get("authorization")
          .replace(/^Bearer /i, "");
        const account = this.#accountOf(loginOf(code));
        if (!idp.userinfo_signed_response_alg) return json(account);
        return new Response(
          this.#sign(idp, idp.userinfo_signed_response_alg, account),
          { headers: { "content-type": "application/jwt" } },
        );
      }
    }
    throw this.#unroutedError(method, url, "unexpected identity provider call");
  };

  #accountOf({ account, loginHint }: Login) {
    return {
      email: loginHint,
      given_name: "Angela Claire Louise",
      sub: loginHint,
      uid: "1",
      usual_name: "DUBOIS",
      ...this.#account,
      ...account,
    };
  }

  #unroutedError(method: string, url: URL, reason: string) {
    this.#unrouted?.push(`IdentityProvidersMock: ${method} ${url}`);
    return new Error(`${reason}: ${url}`);
  }

  #key(idp: MockedIdentityProvider, alg: string) {
    const id = `${idp.url} ${alg}`;
    if (!this.#keys.has(id))
      this.#keys.set(
        id,
        alg === "ES256"
          ? jose.JWK.generateSync("EC", "P-256", { alg, use: "sig" })
          : alg === "HS256"
            ? jose.JWK.generateSync("oct", 256, { alg, use: "sig" })
            : jose.JWK.generateSync("RSA", 2048, { alg, use: "sig" }),
      );
    return this.#keys.get(id);
  }

  #sign(idp: MockedIdentityProvider, alg: string, claims: object) {
    return jose.JWT.sign(
      { aud: idp.clientID, iat: Math.floor(Date.now() / 1000), ...claims },
      this.#key(idp, alg),
      { algorithm: alg, expiresIn: "1h", issuer: issuerOf(idp) },
    );
  }
}
