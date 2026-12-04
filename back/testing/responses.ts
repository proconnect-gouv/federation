import type { Response } from "supertest";

const ENTITIES: Record<string, string> = {
  "&#34;": '"',
  "&#39;": "'",
  "&amp;": "&",
  "&gt;": ">",
  "&lt;": "<",
  "&nbsp;": " ",
  "&quot;": '"',
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export const patterns = {
  randomToken: /^[\w-]{43}$/,
  uuid: new RegExp(`^${UUID}$`),
};

export function htmlToText(html: string) {
  return html
    .replace(/<(head|script|style)\b[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#34|#39|amp|gt|lt|nbsp|quot);/g, (entity) => ENTITIES[entity])
    .replace(new RegExp(UUID, "g"), "<uuid>")
    .replace(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2} UTC[+-]\d+/g, "<timestamp>")
    .replace(/\s+/g, " ")
    .trim();
}

export function htmlPage(response: Response) {
  return {
    contentType: response.headers["content-type"],
    status: response.status,
    text: htmlToText(/<main\b[\s\S]*<\/main>/.exec(response.text)?.[0] ?? ""),
    title: htmlToText(
      /<title>([\s\S]*?)<\/title>/.exec(response.text)?.[1] ?? "",
    ),
  };
}

export function interactionUid(response: Response) {
  return response.headers.location.split("/").at(-1);
}

export function redirection(response: Response) {
  const location = new URL(response.headers.location);
  return {
    callback: `${location.origin}${location.pathname}`,
    contentType: response.headers["content-type"],
    fragment: Object.fromEntries(new URLSearchParams(location.hash.slice(1))),
    query: Object.fromEntries(location.searchParams),
    status: response.status,
  };
}
