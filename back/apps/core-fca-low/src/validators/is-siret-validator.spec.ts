import { IsSiretConstraint } from "./is-siret-validator";

const constraint = new IsSiretConstraint();

describe("IsSiretValidator", () => {
  describe("validate", () => {
    it("should validate the siret of la poste", () => {
      expect(constraint.validate("35600000012345")).toBeTrue();
    });

    it("should validate a string number of 14 figures without empty spaces", () => {
      expect(constraint.validate("81801912700021")).toBeTrue();
    });
  });

  describe("luhnChecksum", () => {
    it("should return the luhn checksum of a string", () => {
      expect(constraint["luhnChecksum"]("1111")).toBe(6);
    });

    it("should return the luhn checksum of a string", () => {
      expect(constraint["luhnChecksum"]("123")).toBe(8);
    });

    it("should return the luhn checksum of a string", () => {
      expect(constraint["luhnChecksum"]("8763")).toBe(20);
    });

    it("should return the luhn checksum of a string", () => {
      expect(constraint["luhnChecksum"]("5521005540026")).toBe(30);
    });
  });
});
