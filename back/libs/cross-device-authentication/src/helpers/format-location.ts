import { IpLocation } from "#libs/ip-geolocation";

export const formatLocation = (location: IpLocation): string =>
  [location.city, location.country].filter(Boolean).join(", ");
