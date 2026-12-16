import { JWT } from "jose";
import { escapeRegExp } from "lodash";
import type { Agent } from "supertest";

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

export const pageText = (html: string) =>
  textOf(html.replace(/<(head|script|style)\b[\s\S]*?<\/\1>/gi, " "));

export const attribute = (tag: string, name: string) => {
  const value = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return value === undefined ? undefined : unescapeHtml(value);
};

const accessibleName = (tag: string, content: string) =>
  attribute(tag, "aria-label") ??
  textOf(
    content.replace(
      /<(\w+)\b[^>]*\saria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g,
      "",
    ),
  );

const labelledInputs = (html: string) =>
  [
    ...html.matchAll(/<label[^>]*\sfor="([^"]+)"[^>]*>([\s\S]*?)<\/label>/g),
  ].flatMap(([, id, label]) => {
    const input = new RegExp(
      `<input[^>]*\\sid="${escapeRegExp(id)}"[^>]*>`,
    ).exec(html)?.[0];
    return input === undefined ? [] : [{ input, label: textOf(label) }];
  });

const ROLE_ELEMENTS = {
  button: /<button\b([^>]*)>([\s\S]*?)<\/button>/g,
  heading: /<h[1-6]\b([^>]*)>([\s\S]*?)<\/h[1-6]>/g,
  link: /<a\b([^>]*\shref="[^"]*"[^>]*)>([\s\S]*?)<\/a>/g,
};

export type Role = keyof typeof ROLE_ELEMENTS | "radio";

export function elementsByRole(html: string, role: Role) {
  return role === "radio"
    ? labelledInputs(html)
        .filter(({ input }) => attribute(input, "type") === "radio")
        .map(({ input, label }) => ({ name: label, tag: input }))
    : [...html.matchAll(ROLE_ELEMENTS[role])].map(([, tag, content]) => ({
        name: accessibleName(tag, content),
        tag,
      }));
}

export function fieldOf(html: string, label: string) {
  const input = labelledInputs(html).find((field) =>
    field.label.includes(label),
  )?.input;
  return input && attribute(input, "name");
}

export function textByAriaLabel(html: string, name: string) {
  const content = new RegExp(
    `<(\\w+)\\b[^>]*\\saria-label="${escapeRegExp(name)}"[^>]*>([\\s\\S]*?)<\\/\\1>`,
  ).exec(html)?.[2];
  return content === undefined ? undefined : textOf(content);
}

export function callbackParams(location: string) {
  const { hash, search } = new URL(location);
  return new URLSearchParams(search || hash.slice(1));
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

export function mailto(href: string) {
  const url = new URL(href);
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

export function optionOf(html: string, label: string) {
  const input = labelledInputs(html).find(
    (field) => field.label === label,
  )?.input;
  const name = input && attribute(input, "name");
  const value = input && attribute(input, "value");
  return name && value !== undefined ? { name, value } : undefined;
}

function buttonLabels(html: string) {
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
    const method = /<form[^>]*\smethod="([^"]+)"/i.exec(form)?.[1];
    return {
      action: unescapeHtml(action),
      fields: hiddenFields(form),
      method: method?.toLowerCase() === "post" ? "post" : "get",
    } as const;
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
