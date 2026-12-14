import { JWT } from "jose";
import type { Agent, Response } from "supertest";

const ENTITIES: Record<string, string> = {
  "&#34;": '"',
  "&#39;": "'",
  "&amp;": "&",
  "&gt;": ">",
  "&lt;": "<",
};

const unescapeHtml = (text: string) =>
  text.replace(/&(?:#34|#39|amp|gt|lt);/g, (entity) => ENTITIES[entity]);

const BLOCK_TAG =
  /<\/?(?:article|aside|blockquote|br|dd|div|dl|dt|fieldset|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|section|table|td|th|tr|ul)\b[^>]*>/gi;

const textOf = (html: string) =>
  unescapeHtml(html.replace(BLOCK_TAG, " ").replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();

export function callbackParams(location: string) {
  const { hash, search } = new URL(location);
  return new URLSearchParams(search || hash.slice(1));
}

export function spCallback(location: string) {
  const { hash, origin, pathname, searchParams } = new URL(location);
  if (hash) throw new Error(`unexpected fragment in ${location}`);
  return { params: searchParams, redirectUri: `${origin}${pathname}` };
}

export function idpAuthorization(location: string) {
  const { origin, searchParams } = new URL(location);
  const rawClaims = searchParams.get("claims");
  const claims: unknown = rawClaims === null ? null : JSON.parse(rawClaims);
  return {
    acr_values: searchParams.get("acr_values"),
    claims,
    login_hint: searchParams.get("login_hint"),
    origin,
    scope: searchParams.get("scope"),
    siret_hint: searchParams.get("siret_hint"),
    sp_id: searchParams.get("sp_id"),
    sp_name: searchParams.get("sp_name"),
  };
}

export function idpEndSession(location: string) {
  const { origin, pathname, searchParams } = new URL(location);
  const extra = [...searchParams.keys()].filter(
    (key) => key !== "id_token_hint" && key !== "post_logout_redirect_uri",
  );
  if (extra.length) throw new Error(`unexpected ${extra} in ${location}`);
  return {
    endpoint: `${origin}${pathname}`,
    idTokenHintIssuer: jwtPayload(searchParams.get("id_token_hint")).iss,
    postLogoutRedirectUri: searchParams.get("post_logout_redirect_uri"),
  };
}

export function jwtHeader(jwt: string): Record<string, unknown> {
  return { ...JWT.decode(jwt, { complete: true }).header };
}

export function jwtPayload(jwt: string): Record<string, unknown> {
  return { ...JWT.decode(jwt) };
}

export function introspectionClaims(jwt: string): Record<string, unknown> {
  const { token_introspection } = jwtPayload(jwt);
  return typeof token_introspection === "object"
    ? { ...token_introspection }
    : {};
}

export function defaultContactReport(body: string | null | undefined) {
  const [, , errors = "", sp = "", idp = ""] = body?.split("\n\n") ?? [];
  const [code, id, message] = errors
    .split("\n")
    .map((line) => /^- .+?\u00a0: "(.*)"(?:\u00a0;|\.)$/.exec(line)?.[1]);
  const quoted = (paragraph: string) =>
    /«\u00a0(.*)\u00a0»\.$/.exec(paragraph)?.[1];
  return { code, id, idpName: quoted(idp), message, spName: quoted(sp) };
}

export function errorPageCode(html: string) {
  return /code erreur : (\S+)/.exec(html)?.[1];
}

export function errorPageMessage(html: string) {
  const message = /message erreur : "(.*)"/.exec(html)?.[1];
  return message === undefined ? undefined : unescapeHtml(message);
}

export function errorPageTitle(html: string) {
  const title = /data-testid="error-section-title"[^>]*>([\s\S]*?)<\/h1>/.exec(
    html,
  )?.[1];
  return title === undefined ? undefined : textOf(title);
}

export function supportLink(html: string) {
  const href = /href="(mailto:[^"]*)"/.exec(html)?.[1];
  if (href === undefined) return undefined;
  const url = new URL(unescapeHtml(href));
  return {
    body: url.searchParams.get("body"),
    subject: url.searchParams.get("subject"),
    to: decodeURIComponent(url.pathname),
  };
}

export function invalidIdentityReport(body: string | null | undefined) {
  const paragraphs = body?.split("\n\n") ?? [];
  const heading = paragraphs.indexOf(
    "Voici l’identité telle que reçue par ProConnect :",
  );
  if (heading < 1) return undefined;
  const constraints: unknown = JSON.parse(paragraphs[heading - 1]);
  const identity: Record<string, unknown> = JSON.parse(
    paragraphs[heading + 1] ?? "{}",
  );
  return { constraints, identity };
}

export function interactionError(html: string) {
  const error = /class="fr-error-text">([^<]*)</.exec(html)?.[1];
  return error === undefined ? undefined : textOf(error);
}

export function interactionLoginHint(html: string) {
  const hint = /data-login-hint="([^"]*)"/.exec(html)?.[1];
  return hint === undefined ? undefined : unescapeHtml(hint);
}

export function identityProviderChoices(html: string) {
  return [
    ...html.matchAll(/<label class="fr-label" for="idp-([^"]+)">([^<]*)</g),
  ].map(([, uid, title]) => ({ title: textOf(title), uid }));
}

export function alertMessage(html: string, kind: "error" | "info") {
  const alert = new RegExp(
    `class="fr-alert fr-alert--${kind}[^"]*">[\\s\\S]*?<p>([\\s\\S]*?)</p>`,
  ).exec(html)?.[1];
  return alert === undefined ? undefined : textOf(alert);
}

export function buttonLabels(html: string) {
  return [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(
    ([, label]) =>
      textOf(label.replace(/<span class="fr-sr-only">[\s\S]*?<\/span>/g, "")),
  );
}

const hiddenFields = (form: string) =>
  Object.fromEntries(
    [...form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)].flatMap(([input]) => {
      const name = /name="([^"]+)"/.exec(input)?.[1];
      const value = /value="([^"]*)"/.exec(input)?.[1] ?? "";
      return name ? [[name, unescapeHtml(value)]] : [];
    }),
  );

export function formOf(html: string, buttonLabel: string) {
  for (const [form, action] of html.matchAll(
    /<form[^>]*action="([^"]+)"[^>]*>[\s\S]*?<\/form>/g,
  )) {
    if (!buttonLabels(form).includes(buttonLabel)) continue;
    return { action: unescapeHtml(action), fields: hiddenFields(form) };
  }
  return undefined;
}

export function logoutForm(html: string) {
  const [form, action] =
    /<form[^>]*action="([^"]+)"[^>]*>[\s\S]*?<\/form>/.exec(html) ?? [];
  return action === undefined
    ? undefined
    : {
        action: new URL(unescapeHtml(action), "http://localhost").pathname,
        fields: hiddenFields(form),
      };
}

export function dataAttribute(html: string, name: string) {
  const value = new RegExp(`data-${name}="([^"]*)"`).exec(html)?.[1];
  return value === undefined ? undefined : unescapeHtml(value);
}

export function xdaRequestIds(html: string) {
  return [...html.matchAll(/data-request-id="([^"]+)"/g)].map(([, id]) => id);
}

export function xdaEmojisForm(html: string) {
  const action = dataAttribute(html, "emojis-displayed-url");
  return action === undefined
    ? undefined
    : { action, fields: { csrfToken: dataAttribute(html, "csrf-token") } };
}

export function mailLink(html: string | undefined) {
  const href =
    html === undefined ? undefined : /<a[^>]*href="([^"]+)"/.exec(html)?.[1];
  return href === undefined ? undefined : unescapeHtml(href);
}

export function otpCode(html: string) {
  return /\b(\d{8})\b/.exec(html)?.[1];
}

export function cookieValue(agent: Agent, name: string) {
  return agent.jar.getCookie(name, {
    domain: "127.0.0.1",
    path: "/",
    script: false,
    secure: false,
  })?.value;
}

export function clearCookies(agent: Agent) {
  agent.jar = new agent.jar.constructor();
}

export function pagePath(response: Response) {
  const { pathname, search } = new URL(response.request.url);
  return `${pathname}${search}`;
}

export function linkHref(html: string, label: string) {
  for (const [, href, text] of html.matchAll(
    /<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g,
  ))
    if (textOf(text) === label) return unescapeHtml(href);
  return undefined;
}

export function xdaRequestDates(html: string) {
  return [...html.matchAll(/<time\s+datetime="([^"]+)"/g)].map(
    ([, date]) => date,
  );
}

export function xdaRequestLocations(html: string) {
  return [...html.matchAll(/Localisation :\s*<strong>([^<]*)<\/strong/g)].map(
    ([, location]) => location,
  );
}
