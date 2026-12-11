import { formatLocation } from "./format-location";

describe(formatLocation.name, () => {
  it.each([
    [{ city: "Paris", country: "France" }, "Paris, France"],
    [{ country: "France" }, "France"],
    [{ city: "Paris" }, "Paris"],
  ])("should format the location %o", (location, expected) => {
    expect(formatLocation(location)).toBe(expected);
  });

  it.each([null, undefined])(
    "should return nothing when the location is unknown (%o)",
    (location) => {
      expect(formatLocation(location)).toBeUndefined();
    },
  );
});
