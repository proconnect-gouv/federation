import { MarkdownGenerator } from "./markdown-generator";

describe("MarkdownGenerator", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.restoreAllMocks();
  });

  describe("generate", () => {
    const envMapMock = {
      instance2: {
        envVar3: "boolean",
      },
      instance1: {
        envVar1: "string",
        envVar2: "number",
      },
    };

    const sortedInstancesMock = [
      {
        instanceName: "instance1",
        envVars: [
          { name: "envVar1", type: "string" },
          { name: "envVar2", type: "number" },
        ],
      },
      {
        instanceName: "instance2",
        envVars: [{ name: "envVar3", type: "boolean" }],
      },
    ];

    beforeEach(() => {
      jest
        .spyOn(MarkdownGenerator, "sortInstances")
        .mockReturnValue(sortedInstancesMock);

      jest.spyOn(MarkdownGenerator, "generateMarkdownContent");
    });

    it("should sort the instances", () => {
      // When
      MarkdownGenerator.generate(envMapMock);

      // Then
      expect(MarkdownGenerator.sortInstances).toHaveBeenCalledTimes(1);
      expect(MarkdownGenerator.sortInstances).toHaveBeenCalledWith(envMapMock);
    });
  });

  describe("sortInstances", () => {
    const envMapMock = {
      instance2: {
        envVar3: "boolean",
      },
      instance1: {
        envVar1: "string",
        envVar2: "number",
      },
    };

    const sortedInstancesMock = [
      {
        instanceName: "instance1",
        envVars: [
          { name: "envVar1", type: "string" },
          { name: "envVar2", type: "number" },
        ],
      },
      {
        instanceName: "instance2",
        envVars: [{ name: "envVar3", type: "boolean" }],
      },
    ];
    beforeEach(() => {
      jest.spyOn(MarkdownGenerator, "sortInstancesEnvVars");
    });

    it("should sort the env variables for each instance", () => {
      // When
      MarkdownGenerator.sortInstances(envMapMock);

      // Then
      expect(MarkdownGenerator.sortInstancesEnvVars).toHaveBeenCalledTimes(2);
      expect(MarkdownGenerator.sortInstancesEnvVars).toHaveBeenNthCalledWith(
        1,
        ["envVar1", "envVar2"],
        envMapMock.instance1,
      );
      expect(MarkdownGenerator.sortInstancesEnvVars).toHaveBeenNthCalledWith(
        2,
        ["envVar3"],
        envMapMock.instance2,
      );
    });
  });
});
