/**
 * Error answered by the MaxMind API, forwarding its HTTP status and its body.
 */
export class IpGeolocationApiError extends Error {
  readonly name = "IpGeolocationApiError";

  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string | undefined,
  ) {
    super(message ?? `Unexpected HTTP status ${status}`);
  }
}

/**
 * The IP address is missing, invalid or not public: MaxMind cannot locate it.
 */
export class IpGeolocationNotQueryableIpError extends Error {
  readonly name = "IpGeolocationNotQueryableIpError";

  constructor() {
    super("The IP address is missing, invalid or not public");
  }
}

/**
 * MaxMind knows the IP address, but neither its city nor its country.
 */
export class IpGeolocationUnknownLocationError extends Error {
  readonly name = "IpGeolocationUnknownLocationError";

  constructor() {
    super("Neither the city nor the country of the IP address is known");
  }
}
