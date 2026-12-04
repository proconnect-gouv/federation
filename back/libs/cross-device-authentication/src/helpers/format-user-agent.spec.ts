import { formatUserAgent } from "./format-user-agent";

describe(formatUserAgent.name, () => {
  it("should fall back to an unknown browser label for an unparsable user agent", () => {
    expect(formatUserAgent("curl/8.7.1")).toBe("Navigateur inconnu");
  });

  it("should fall back to an unknown browser label for an empty user agent", () => {
    expect(formatUserAgent("")).toBe("Navigateur inconnu");
  });
});
