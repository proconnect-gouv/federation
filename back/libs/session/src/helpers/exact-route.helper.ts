import { RequestMethod } from "@nestjs/common";
import { RouteInfo } from "@nestjs/common/interfaces";

/**
 * Plain string routes are mounted with `app.use()` and match as prefixes
 * ("/session/end" also matches "/session/end/confirm"). A RouteInfo is mounted
 * as an Express route, which matches the path exactly.
 */
export const exactRoute = (path: string): RouteInfo => ({
  path,
  method: RequestMethod.ALL,
});
