import { Response } from "express";
import { ErrorPageParams } from "../types/error-page-params";

// res.render() without a callback makes Express send the HTML itself. Express 5
// always calls the render callback on the next tick, so Koa (oidc-provider)
// would respond first and Express would then fail with ERR_HTTP_HEADERS_SENT.
// We render the HTML to a string instead, so that Koa sends it as ctx.body.
export function renderErrorPage(
  res: Response,
  errorPageParams: ErrorPageParams,
): Promise<string> {
  return new Promise((resolve, reject) => {
    res.render("error", errorPageParams, (err: Error | null, html: string) => {
      if (err) {
        return reject(err);
      }
      resolve(html);
    });
  });
}
