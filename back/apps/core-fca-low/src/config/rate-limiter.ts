import type { RateLimiterConfig } from "#libs/rate-limiter";
import { RateLimiterKeyPrefix } from "#libs/rate-limiter";

const rateLimiterConfig: RateLimiterConfig = {
  rateLimiterParams: [
    {
      keyPrefix: RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
      points: 10, // 10 requests
      duration: 5 * 60, // per 5 minutes per email address
    },
    {
      keyPrefix: RateLimiterKeyPrefix.XDA_CREATE_REQUEST,
      points: 5, // 5 created cross device authentication requests
      duration: 15 * 60, // per 15 minutes per email address
    },
    {
      keyPrefix: RateLimiterKeyPrefix.XDA_NOT_REVIEWED_REQUESTS,
      // 5 cross device authentication requests not reviewed yet: a point is
      // given back when a request is reviewed, but not when it expires
      points: 5,
      // per hour per email address, which covers the lifetime of a request
      // (see the durations of the CrossDeviceAuthentication config)
      duration: 60 * 60,
    },
  ],
};

export default rateLimiterConfig;
