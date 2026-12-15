import type { RequestHandler } from "express";

// `oidc-provider` runs with `proxy = true` and Express with `trust proxy`, so
// both read the host from `X-Forwarded-Host`. oidc-provider builds the
// discovery endpoints (`token_endpoint`, `jwks_uri`…) from it: a client sending
// `X-Forwarded-Host: example.org` gets them on example.org, and a cache in
// front would serve that document to service providers.
// Dropping an unknown value makes both fall back to `Host`, which the ingress
// only routes for our domains.
export function dropUnknownForwardedHost(
  allowedHosts: string[],
): RequestHandler {
  const allowed = new Set(allowedHosts.map((host) => host.toLowerCase()));

  return (req, _res, next) => {
    const forwardedHost = req.headers["x-forwarded-host"];
    // A comma-separated list (several proxies, or a duplicated header) is
    // never in the allowlist, so it is dropped too.
    if (
      forwardedHost !== undefined &&
      !allowed.has(String(forwardedHost).trim().toLowerCase())
    ) {
      delete req.headers["x-forwarded-host"];
    }
    next();
  };
}
