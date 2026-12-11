import type { Agent, Response } from "supertest";

import {
  type IdentityProviderAnswer,
  loginAtIdentityProvider,
} from "#mocks/oidc-client";

import { errorPageCode } from "./page-readers";

export const MOCK_SP_QUERY = {
  claims: JSON.stringify({ id_token: { amr: null } }),
  client_id: "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950",
  nonce: "f23f6cebd994466d1de0975d21471294fd729a2a6e5b16dbf0d6f6247a2f6917",
  redirect_uri: "https://sp1-local.proconnect.127.0.0.1.nip.io/oidc-callback",
  response_type: "code",
  scope: "openid email given_name usual_name",
  state: "00919d38c2f28fd6aa362042ee987200b8e8fee50a1a04bd34d192e40fe1186b",
};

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
    private readonly query: Record<string, string>,
  ) {}

  async clickProConnect(extraQuery: Record<string, string> = {}) {
    const response = await this.get("/api/v2/authorize", {
      ...this.query,
      ...extraQuery,
    });
    return new AtInteraction(this.agent, response);
  }

  get(path: string, query: object = {}) {
    return followRedirects({ agent: this.agent, path, query });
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

  get state() {
    return redirectUrl(this.response).searchParams.get("state");
  }
}

class SignedIn {
  constructor(readonly response: Response) {}

  get code() {
    return redirectUrl(this.response).searchParams.get("code");
  }
}
