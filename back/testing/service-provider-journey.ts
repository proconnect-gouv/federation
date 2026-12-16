import type { Agent, Response } from "supertest";

import {
  type IdentityProviderAnswer,
  loginAtIdentityProvider,
  logoutAtIdentityProvider,
} from "#mocks/oidc-client";

import { serviceProviders } from "#seed/service-providers";
import { tokenRequest } from "./api-common-requests";
import {
  errorPageCode,
  formOf,
  logoutForm,
  pagePath,
  xdaEmojisForm,
} from "./page-readers";

type Claims = { id_token: Record<string, unknown> };

export type ServiceProviderQuery = {
  [param: string]: Claims | string | undefined;
  claims?: Claims;
};

export const MOCK_SP_QUERY = {
  claims: { id_token: { amr: null } },
  client_id: "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950",
  nonce: "f23f6cebd994466d1de0975d21471294fd729a2a6e5b16dbf0d6f6247a2f6917",
  redirect_uri: "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback",
  response_type: "code",
  scope: "openid email given_name usual_name",
  state: "00919d38c2f28fd6aa362042ee987200b8e8fee50a1a04bd34d192e40fe1186b",
};

function authorizeQuery({ claims, ...query }: ServiceProviderQuery) {
  return {
    ...query,
    claims: JSON.stringify({
      id_token: { ...MOCK_SP_QUERY.claims.id_token, ...claims?.id_token },
    }),
  };
}

export async function followRedirects({
  agent,
  path,
  query = {},
}: {
  agent: Agent;
  path: string;
  query?: object;
}) {
  let response = await agent.get(path).query(query);
  for (let hops = 0; ; hops++) {
    const location = response.headers.location?.replace(
      /^http:\/\/127\.0\.0\.1:\d+/,
      "",
    );
    if (!location?.startsWith("/")) return response;
    if (hops === 10)
      throw new Error(`more than 10 redirects, last to ${location}`);
    response = await agent.get(location);
  }
}

export async function submitForm({
  agent,
  body,
  path,
}: {
  agent: Agent;
  body: object;
  path: string;
}) {
  const response = await agent.post(path).type("form").send(body);
  const location = response.headers.location?.replace(
    /^http:\/\/127\.0\.0\.1:\d+/,
    "",
  );
  return location?.startsWith("/")
    ? followRedirects({ agent, path: location })
    : response;
}

async function clickButton(agent: Agent, page: Response, label: string) {
  const form = formOf(page.text, label);
  if (!form)
    throw unexpected({ expected: `the "${label}" button`, response: page });
  return submitForm({ agent, body: form.fields, path: form.action });
}

function redirectUrl(response: Response) {
  const { location } = response.headers;
  if (!location?.startsWith("https://"))
    throw unexpected({ expected: "a redirect", response });
  return new URL(location);
}

function unexpected({
  expected,
  response,
}: {
  expected: string;
  response: Response;
}) {
  return new Error(
    `expected ${expected}, got ${response.status} ${response.headers.location ?? errorPageCode(response.text)}`,
  );
}

export class AtServiceProvider {
  constructor(
    readonly agent: Agent,
    private readonly query: ServiceProviderQuery,
  ) {}

  atIdentityProvider(response: Response) {
    return new AtIdentityProvider(this.agent, response);
  }

  authorize(query: ServiceProviderQuery = {}) {
    return this.agent
      .get("/api/v2/authorize")
      .query(authorizeQuery({ ...this.query, ...query }));
  }

  async clickProConnect(extraQuery: ServiceProviderQuery = {}) {
    const response = await this.get(
      "/api/v2/authorize",
      authorizeQuery({ ...this.query, ...extraQuery }),
    );
    return new AtInteraction(this.agent, response);
  }

  get(path: string, query: object = {}) {
    return followRedirects({ agent: this.agent, path, query });
  }

  async logout(
    idToken: string,
    { atIdentityProvider = true, postLogoutRedirect = true } = {},
  ) {
    const endSession = await this.get("/api/v2/session/end", {
      id_token_hint: idToken,
      ...(postLogoutRedirect && {
        post_logout_redirect_uri: this.#seed().post_logout_redirect_uris[0],
      }),
    });
    const callback =
      atIdentityProvider &&
      logoutAtIdentityProvider(redirectUrl(endSession).href);
    const confirmation = callback
      ? await this.get(`${callback.pathname}${callback.search}`)
      : endSession;
    const form = logoutForm(confirmation.text);
    if (!form)
      throw unexpected({
        expected: "the logout form",
        response: confirmation,
      });
    const response = await submitForm({
      agent: this.agent,
      body: { ...form.fields, logout: "yes" },
      path: form.action,
    });
    return { endSession, response };
  }

  async submitProConnect() {
    const response = await submitForm({
      agent: this.agent,
      body: authorizeQuery(this.query),
      path: "/api/v2/authorize",
    });
    return new AtInteraction(this.agent, response);
  }

  token(code: string, extra: Record<string, string> = {}) {
    return this.agent
      .post("/api/v2/token")
      .type("form")
      .send({
        ...tokenRequest,
        client_id: this.query.client_id,
        code,
        redirect_uri: this.query.redirect_uri,
        ...extra,
      });
  }

  userinfo(accessToken: string) {
    return this.agent
      .get("/api/v2/userinfo")
      .set("Authorization", `Bearer ${accessToken}`)
      .buffer(true);
  }

  #seed() {
    const seed = Object.values(serviceProviders).find(
      ({ key }) => key === this.query.client_id,
    );
    if (!seed)
      throw new Error(`no seeded service provider ${this.query.client_id}`);
    return seed;
  }
}

class AtInteraction {
  constructor(
    private readonly agent: Agent,
    readonly response: Response,
  ) {}

  async continueWithEmail(email: string) {
    const csrfToken = /name="csrfToken" value="([^"]+)"/.exec(
      this.response.text,
    )?.[1];
    if (!csrfToken)
      throw unexpected({
        expected: "the interaction page",
        response: this.response,
      });
    const response = await this.agent
      .post("/api/v2/redirect-to-idp")
      .type("form")
      .send({ csrfToken, email });
    return new AtIdentityProvider(this.agent, response);
  }
}

class AtIdentityProvider {
  constructor(
    private readonly agent: Agent,
    readonly response: Response,
  ) {}

  async authenticate(answer: IdentityProviderAnswer = {}) {
    const { code, state } = loginAtIdentityProvider(
      redirectUrl(this.response).href,
      answer,
    );
    const response = await followRedirects({
      agent: this.agent,
      path: "/api/v2/oidc-callback",
      query: { code, state },
    });
    return new SignedIn(response);
  }

  async approveFromRieComputer(email: string, rieComputer: AtServiceProvider) {
    const warning = await followRedirects({
      agent: this.agent,
      path: this.response.headers.location,
    });
    const flow = await clickButton(
      this.agent,
      warning,
      "Vérifier depuis le poste sécurisé",
    );
    const reviewerInteraction = await rieComputer.clickProConnect();
    const reviewerIdentityProvider =
      await reviewerInteraction.continueWithEmail(email);
    const reviewerWarning = await rieComputer.get(
      reviewerIdentityProvider.response.headers.location,
    );
    await rieComputer
      .atIdentityProvider(
        await clickButton(rieComputer.agent, reviewerWarning, "Continuer"),
      )
      .authenticate();
    await this.#review(rieComputer);
    const emojisForm = xdaEmojisForm(flow.text);
    if (!emojisForm)
      throw unexpected({ expected: "the emojis form", response: flow });
    await submitForm({
      agent: this.agent,
      body: emojisForm.fields,
      path: emojisForm.action,
    });
    await clickButton(
      rieComputer.agent,
      await this.#review(rieComputer),
      "Oui",
    );
    const approved = await followRedirects({
      agent: this.agent,
      path: pagePath(flow),
    });
    return new SignedIn(
      await clickButton(
        this.agent,
        approved,
        "Continuer vers le Fournisseur de Service",
      ),
    );
  }

  get state() {
    return redirectUrl(this.response).searchParams.get("state");
  }

  async #review(rieComputer: AtServiceProvider) {
    const requests = await rieComputer.get(
      "/api/v2/cross-device-authentication-requests",
    );
    return clickButton(rieComputer.agent, requests, "Vérifier");
  }
}

class SignedIn {
  constructor(readonly response: Response) {}

  get code() {
    return redirectUrl(this.response).searchParams.get("code");
  }
}
