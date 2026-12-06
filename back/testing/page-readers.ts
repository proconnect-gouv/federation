export function callbackParams(location: string) {
  const { hash, search } = new URL(location);
  return new URLSearchParams(search || hash.slice(1));
}

export function errorPageCode(html: string) {
  return /code erreur : (\S+)/.exec(html)?.[1];
}

export function errorPageMessage(html: string) {
  return /message erreur : "(.*)"/.exec(html)?.[1];
}
