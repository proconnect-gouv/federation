import { validate, version } from "uuid";

export const Sub = {
  isValid: (value: unknown) =>
    typeof value === "string" && validate(value) && version(value) === 4,
};
