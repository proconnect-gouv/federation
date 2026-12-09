import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashWithSalt } from "./hash.ts";

// Expected values computed with the former Python implementation:
// hashlib.blake2b(value.encode(), key=salt.encode(), digest_size=16).hexdigest()
describe("hashWithSalt", () => {
  for (const [value, salt, expected] of [
    ["a", "k", "191eb557ce344479c0c0266b4091c51d"],
    ["sub-1", "test-salt", "f3fb5b24c28a0364628fbf788eaa1e60"],
    ["éàü 日本", "sel-accentué", "9bccc54331358a6481f8cbf1737c5031"],
    ["x".repeat(1000), "k".repeat(64), "3e5b4d023fc1786149b789e204ee03f3"],
  ] as const) {
    it(`matches Python for ${JSON.stringify(value.slice(0, 20))}`, () => {
      assert.equal(hashWithSalt(value, salt), expected);
    });
  }

  it("rejects a salt longer than 64 bytes, like Python", () => {
    assert.throws(() => hashWithSalt("a", "k".repeat(65)));
  });
});
