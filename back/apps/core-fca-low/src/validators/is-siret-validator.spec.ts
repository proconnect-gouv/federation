import { IsSiretConstraint } from "./is-siret-validator";

const constraint = new IsSiretConstraint();

describe("IsSiretValidator", () => {
  describe("validate", () => {
    it("should validate the siret of la poste", () => {
      expect(constraint.validate("35600000012345")).toBeTrue();
    });

    it("should not validate a lunh compliant string number of 13 figures", () => {
      expect(constraint.validate("5521005540026")).toBeFalse();
    });
  });
});
