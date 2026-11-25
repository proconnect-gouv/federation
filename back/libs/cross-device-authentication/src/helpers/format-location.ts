import { IpLocation } from "#libs/ip-geolocation";

export const formatLocation = (
  location: IpLocation | null | undefined,
): string | undefined => {
  if (!location) {
    return undefined;
  }
  return [location.city, location.country].filter(Boolean).join(", ");
};
