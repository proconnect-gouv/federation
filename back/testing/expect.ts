import { expect } from "expect";
import * as matchers from "jest-extended";

type JestExtendedMatchers<R> = {
  [
    K in keyof CustomMatchers<R> as string extends K ? never : K
  ]: CustomMatchers<R>[K];
};

declare module "expect" {
  interface Matchers<
    R extends void | Promise<void>,
    T = unknown,
  > extends JestExtendedMatchers<R> {}
}

expect.extend(matchers);

export { expect };
