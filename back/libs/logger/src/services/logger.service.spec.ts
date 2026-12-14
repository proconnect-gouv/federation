import { ConfigService } from "#libs/config";
import { Test, TestingModule } from "@nestjs/testing";
import { LogLevels, TrackedEvent } from "../enums";
import { PLUGIN_SERVICES } from "../tokens";
import { LoggerService } from "./logger.service";

describe("LoggerService", () => {
  const { debug, error, info, log, trace, warn } = console;
  let logs: unknown[];
  let service: LoggerService;

  async function createLoggerService(threshold: LogLevels) {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoggerService,
        {
          provide: ConfigService,
          useValue: { get: () => ({ threshold }) },
        },
        {
          provide: PLUGIN_SERVICES,
          useValue: [
            { getContext: () => ({ sessionId: "session-id" }) },
            { getContext: () => ({ spId: "sp-id" }) },
          ],
        },
      ],
    }).compile();

    return module.get<LoggerService>(LoggerService);
  }

  function entry(fields: Record<string, unknown>) {
    return {
      hostname: expect.any(String),
      pid: process.pid,
      time: expect.any(Number),
      ...fields,
    };
  }

  beforeEach(async () => {
    logs = [];
    jest.spyOn(process.stdout, "write").mockImplementation((line) => {
      logs.push(JSON.parse(line.toString()));
      return true;
    });

    service = await createLoggerService(LogLevels.TRACE);
  });

  afterEach(() => {
    Object.assign(console, { debug, error, info, log, trace, warn });
    jest.restoreAllMocks();
  });

  it("should write that the console is overloaded once ready", () => {
    expect(logs).toEqual([
      entry({
        level: "info",
        levelNumber: 30,
        msg: "Logger is ready and native console is now overloaded.",
      }),
    ]);
  });

  describe("once ready", () => {
    beforeEach(() => {
      logs = [];
    });

    it("should write each level method at its pino level, with the plugins context", () => {
      service.fatal("fatal message");
      service.error("error message");
      service.warn("warn message");
      service.info("info message");
      service.debug("debug message");
      service.trace("trace message");

      expect(logs).toEqual([
        entry({
          level: "fatal",
          levelNumber: 60,
          msg: "fatal message",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "error",
          levelNumber: 50,
          msg: "error message",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "warn",
          levelNumber: 40,
          msg: "warn message",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "info",
          levelNumber: 30,
          msg: "info message",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "debug",
          levelNumber: 20,
          msg: "debug message",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "trace",
          levelNumber: 10,
          msg: "trace message",
          sessionId: "session-id",
          spId: "sp-id",
        }),
      ]);
    });

    it("should route each console method to the matching level", () => {
      console.error("console error");
      console.warn("console warn");
      console.log("console log");
      console.info("console info");
      console.debug("console debug");
      console.trace("console trace");

      expect(logs).toEqual([
        entry({
          level: "error",
          levelNumber: 50,
          msg: "console error",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "warn",
          levelNumber: 40,
          msg: "console warn",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "info",
          levelNumber: 30,
          msg: "console log",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "info",
          levelNumber: 30,
          msg: "console info",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "debug",
          levelNumber: 20,
          msg: "console debug",
          sessionId: "session-id",
          spId: "sp-id",
        }),
        entry({
          level: "trace",
          levelNumber: 10,
          msg: "console trace",
          sessionId: "session-id",
          spId: "sp-id",
        }),
      ]);
    });

    it("should interpolate the arguments into the message", () => {
      service.debug("test %s %s", "arg1", "arg2");

      expect(logs).toEqual([
        entry({
          level: "debug",
          levelNumber: 20,
          msg: "test arg1 arg2",
          sessionId: "session-id",
          spId: "sp-id",
        }),
      ]);
    });

    it("should merge the given object under the plugins context", () => {
      service.debug(
        { sessionId: "overridden", test: "test" },
        "test %s",
        "arg1",
      );

      expect(logs).toEqual([
        entry({
          level: "debug",
          levelNumber: 20,
          msg: "test arg1",
          sessionId: "session-id",
          spId: "sp-id",
          test: "test",
        }),
      ]);
    });

    it("should drop a first argument that is neither a string nor an object", () => {
      service.debug(123, "test %s", "arg1");

      expect(logs).toEqual([
        entry({
          level: "debug",
          levelNumber: 20,
          msg: "test arg1",
          sessionId: "session-id",
          spId: "sp-id",
        }),
      ]);
    });

    it("should skip the levels under the configured threshold", async () => {
      const infoService = await createLoggerService(LogLevels.INFO);
      logs = [];

      infoService.debug("hidden message");
      infoService.info("shown message");

      expect(logs).toEqual([
        entry({
          level: "info",
          levelNumber: 30,
          msg: "shown message",
          sessionId: "session-id",
          spId: "sp-id",
        }),
      ]);
    });

    it("should track the event with its step, the given context and the plugins context", () => {
      service.track(TrackedEvent.FC_CROSS_DEVICE_AUTHENTICATION_CONSUMED, {
        crossDeviceAuthenticationRequestId: "request-id",
        sessionId: "overridden",
      });

      expect(logs).toEqual([
        entry({
          crossDeviceAuthenticationRequestId: "request-id",
          event: "FC_CROSS_DEVICE_AUTHENTICATION_CONSUMED",
          level: "info",
          levelNumber: 30,
          sessionId: "session-id",
          spId: "sp-id",
          step: "4.8.0",
        }),
      ]);
    });

    it("should track the event without any given context", () => {
      service.track(TrackedEvent.FC_VERIFIED);

      expect(logs).toEqual([
        entry({
          event: "FC_VERIFIED",
          level: "info",
          levelNumber: 30,
          sessionId: "session-id",
          spId: "sp-id",
          step: "5.0.0",
        }),
      ]);
    });
  });
});
