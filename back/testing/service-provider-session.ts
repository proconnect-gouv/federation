import type { Response as HttpResponse } from "supertest";

import { serviceProviders } from "#seed/service-providers";
import TEST_CONFIG from "../apps/core-fca-low/.mocks/config";
import { agents } from "./agents";
import { redirection } from "./responses";
import type { TestingBench } from "./test-bench";

export type AuthorizeQuery = Partial<{
  acr_values: string;
  claims: string;
  client_id: string;
  code_challenge: string;
  code_challenge_method: string;
  idp_hint: string;
  login_hint: string;
  nonce: string;
  prompt: string;
  redirect_uri: string;
  response_type: string;
  scope: string;
  siret_hint: string;
  state: string;
}>;

export type ResolvedAuthorizeQuery = AuthorizeQuery &
  Required<
    Pick<
      AuthorizeQuery,
      | "client_id"
      | "nonce"
      | "redirect_uri"
      | "response_type"
      | "scope"
      | "state"
    >
  >;

export type ServiceProviderSessionState =
  "fresh" | "authorized" | "redirected-to-idp";

export class ServiceProviderSession<
  State extends ServiceProviderSessionState = "fresh",
> {
  readonly #overrides: AuthorizeQuery;
  readonly query: ResolvedAuthorizeQuery;
  readonly state: State;

  constructor(
    private readonly bench: TestingBench,
    readonly name: keyof typeof serviceProviders,
    query: AuthorizeQuery = {},
    readonly agent = bench.agent(),
    readonly authorizeResponse?: HttpResponse,
    state: State = "fresh" as State,
  ) {
    const { key, redirect_uris } = serviceProviders[name];
    this.#overrides = query;
    this.query = Object.fromEntries(
      Object.entries({
        client_id: key,
        nonce: "sp-nonce-of-at-least-32-characters-long",
        redirect_uri: redirect_uris[0],
        response_type: "code",
        scope: "openid email given_name usual_name",
        state: "sp-state-of-at-least-32-characters-long",
        ...query,
      }).filter(([, value]) => value !== undefined),
    ) as ResolvedAuthorizeQuery;
    this.state = state;
  }

  async authorize(this: ServiceProviderSession<"fresh">) {
    const response = await this.#authorize();
    return { response, session: this.#next("authorized", response) };
  }

  async redirectToIdp(
    this: ServiceProviderSession<"fresh" | "authorized">,
    { email = agents.jean.email }: { email?: string } = {},
  ) {
    const authorize = this.authorizeResponse ?? (await this.#authorize());
    const interaction = await this.agent.get(
      this.#path(authorize.headers.location),
    );
    const redirectToIdp =
      interaction.status === 200
        ? await this.agent
            .post("/redirect-to-idp")
            .type("form")
            .send({
              csrfToken: /name="csrfToken" value="([^"]+)"/.exec(
                interaction.text,
              )[1],
              email,
            })
        : undefined;
    return {
      authorize,
      idpRedirection: redirection(redirectToIdp ?? interaction),
      interaction,
      redirectToIdp,
      session: this.#next("redirected-to-idp"),
    };
  }

  async signIn(
    this: ServiceProviderSession<"fresh" | "authorized">,
    { email = agents.jean.email }: { email?: string } = {},
  ) {
    const { authorize, interaction, redirectToIdp } = await this.redirectToIdp({
      email,
    });
    const { code, state } = this.bench.identityProvidersMock.login(
      (redirectToIdp ?? interaction).headers.location,
      { account: agents.jean },
    );
    const callback = await this.agent
      .get("/oidc-callback")
      .query({ code, state });
    const verify = await this.agent.get(this.#path(callback.headers.location));
    const resume = await this.agent.get(this.#path(verify.headers.location));
    return { authorize, callback, interaction, redirectToIdp, resume, verify };
  }

  #authorize() {
    return this.agent.get("/authorize").query(this.query);
  }

  #next<Next extends ServiceProviderSessionState>(
    state: Next,
    authorizeResponse?: HttpResponse,
  ) {
    return new ServiceProviderSession<Next>(
      this.bench,
      this.name,
      this.#overrides,
      this.agent,
      authorizeResponse,
      state,
    );
  }

  #path(location: string) {
    const url = new URL(location, "http://bench");
    return url.pathname.replace(TEST_CONFIG.App.urlPrefix, "") + url.search;
  }
}
