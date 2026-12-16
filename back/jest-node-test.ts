import { jest } from "@jest/globals";
import type { mock as nodeMock } from "node:test";

export {
  afterAll as after,
  beforeAll as before,
  describe,
  it,
} from "@jest/globals";

export const mock = {
  timers: {
    enable({
      apis,
      now,
    }: NonNullable<Parameters<typeof nodeMock.timers.enable>[0]>) {
      if (apis.join() !== "Date")
        throw new Error("jest-node-test.ts only mocks the Date timer");
      jest.useFakeTimers({
        doNotFake: [
          "cancelAnimationFrame",
          "cancelIdleCallback",
          "clearImmediate",
          "clearInterval",
          "clearTimeout",
          "hrtime",
          "nextTick",
          "performance",
          "queueMicrotask",
          "requestAnimationFrame",
          "requestIdleCallback",
          "setImmediate",
          "setInterval",
          "setTimeout",
        ],
        now,
      });
    },
    [Symbol.dispose]() {
      jest.useRealTimers();
    },
  },
};
