import { ModuleMocker } from "jest-mock";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import "reflect-metadata";
import { expect } from "./expect";

Object.assign(globalThis, {
  afterAll: after,
  afterEach,
  beforeAll: before,
  beforeEach,
  describe,
  expect,
  it,
  jest: new ModuleMocker(globalThis),
  test: it,
});
