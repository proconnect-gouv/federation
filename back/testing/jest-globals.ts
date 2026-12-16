import { ModernFakeTimers } from "@jest/fake-timers";
import { expect } from "expect";
import { bind } from "jest-each";
import * as matchers from "jest-extended";
import { ModuleMocker } from "jest-mock";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import "reflect-metadata";

type FakeTimersOptions = ConstructorParameters<typeof ModernFakeTimers>[0];
type FakeTimersConfig = Parameters<ModernFakeTimers["useFakeTimers"]>[0];

expect.extend(matchers);

const mocker = new ModuleMocker(globalThis);
const timers = new ModernFakeTimers({
  config: { fakeTimers: {} } as FakeTimersOptions["config"],
  global: globalThis,
});

if (process.env.NODE_TEST_CONTEXT) afterEach(() => timers.useRealTimers());

const jest = {
  clearAllMocks: () => mocker.clearAllMocks(),
  fn: mocker.fn.bind(mocker),
  mocked: mocker.mocked.bind(mocker),
  resetAllMocks: () => mocker.resetAllMocks(),
  restoreAllMocks: () => mocker.restoreAllMocks(),
  setSystemTime: (now?: number | Date) => timers.setSystemTime(now),
  spyOn: mocker.spyOn.bind(mocker),
  useFakeTimers: (config?: FakeTimersConfig) => {
    timers.useFakeTimers(config);
    return jest;
  },
  useRealTimers: () => {
    timers.useRealTimers();
    return jest;
  },
};

Object.assign(globalThis, {
  afterAll: after,
  afterEach,
  beforeAll: before,
  beforeEach,
  describe: Object.assign(describe, {
    each: bind((title: string, fn: () => void) => describe(title, fn), false),
  }),
  expect,
  it: Object.assign(it, {
    each: bind((title: string, fn: () => void) => it(title, fn)),
  }),
  jest,
  test: it,
});
