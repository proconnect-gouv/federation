import { ConfigService } from "#libs/config";
import { Test, TestingModule } from "@nestjs/testing";
import crypto from "crypto";
import {
  CryptographyService,
  RANDOM_MIN_ENTROPY,
} from "./cryptography.service";
import { LowEntropyArgumentException, PasswordHashFailure } from "./exceptions";

describe("CryptographyService", () => {
  let service: CryptographyService;

  const mockEncryptKey = "p@ss p@rt0ut";
  const mockData = {
    given_name: "Chuck",
    family_name: "NORRIS",
  };
  const mockDataToEncrypt = JSON.stringify(mockData);
  const mockDecryptedData = mockDataToEncrypt;

  const mockRandomBytes12 = Buffer.from("424242424242", "utf8");
  const mockAuthTag16 = Buffer.from("2121212121212121", "utf8");
  const mockCiphertext = Buffer.from(
    "Chuck Norris cannot be ciphered, it's the cipher who is chuck-norissed",
    "utf8",
  );
  const mockCipher = Buffer.concat([
    mockRandomBytes12,
    mockAuthTag16,
    mockCiphertext,
  ]);

  const mockHashDigestedHash =
    "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8";

  const mockCrypto = {
    randomBytes: jest.fn(),
    createHash: jest.fn(),
    createHmac: jest.fn(),
    createCipheriv: jest.fn(),
    createDecipheriv: jest.fn(),
    pbkdf2: jest.fn(),
  };

  const mockDecipherGcm = {
    update: jest.fn(),
    setAuthTag: jest.fn(),
    final: jest.fn(),
  };

  const mockHash = {
    update: jest.fn(),
    digest: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [CryptographyService, ConfigService],
    })
      .overrideProvider(ConfigService)
      .useValue(mockConfigService)
      .compile();

    service = module.get<CryptographyService>(CryptographyService);
  });

  describe("hash", () => {
    beforeEach(() => {
      jest
        .spyOn(crypto, "createHash")
        .mockImplementationOnce(mockCrypto.createHash);
      mockCrypto.createHash.mockReturnValueOnce(mockHash);

      mockHash.digest.mockReturnValueOnce(mockHashDigestedHash);
    });

    it("should create a Hash instance with sha256 if no algorythm is given", () => {
      // Given
      const data = "someStringToHashBuddyIfYouMay/IMeanObeyNow/FasterForest";
      const inputEncoding = "utf8";
      const alg = undefined;
      const outputDigest = "hex";

      // action
      service.hash(data, inputEncoding, alg, outputDigest);

      // expect
      expect(mockCrypto.createHash).toHaveBeenCalledTimes(1);
      expect(mockCrypto.createHash).toHaveBeenCalledWith("sha256");
    });

    it("should call hash instance update with data and default input encoding", () => {
      // Given
      const data = "someStringToHashBuddyIfYouMay/IMeanObeyNow/FasterForest";
      const inputEncoding = undefined;
      const alg = "sha256";
      const outputDigest = "hex";

      // action
      service.hash(data, inputEncoding, alg, outputDigest);

      // expect
      expect(mockHash.update).toHaveBeenCalledTimes(1);
      expect(mockHash.update).toHaveBeenCalledWith(data, "utf8");
    });

    it("should digest the hash to hex format", () => {
      // Given
      const data = "someStringToHashBuddyIfYouMay/IMeanObeyNow/FasterForest";
      const inputEncoding = "utf8";
      const alg = "sha256";
      const outputDigest = undefined;

      // action
      service.hash(data, inputEncoding, alg, outputDigest);

      // expect
      expect(mockHash.digest).toHaveBeenCalledTimes(1);
      expect(mockHash.digest).toHaveBeenCalledWith("hex");
    });
  });

  describe("genRandomString", () => {
    it("should throw if length is lower than RANDOM_MIN_ENTROPY", () => {
      // Given
      const lengthMock = RANDOM_MIN_ENTROPY - 1;
      // Then
      expect(() => service.genRandomString(lengthMock)).toThrow(
        LowEntropyArgumentException,
      );
    });
  });

  describe("decrypt", () => {
    beforeEach(() => {
      jest
        .spyOn(crypto, "createDecipheriv")
        .mockImplementationOnce(mockCrypto.createDecipheriv);
      mockCrypto.createDecipheriv.mockReturnValueOnce(mockDecipherGcm);
      mockDecipherGcm.update.mockReturnValueOnce(mockDecryptedData);
    });

    it("should throw an error when given cipher length is lower than cipher head length", () => {
      //setup
      const WRONG_CIPHER = Buffer.from("LOWER_THAN_28_BYTES_STRING", "utf8");

      // action
      try {
        service["decrypt"](mockEncryptKey, WRONG_CIPHER);
      } catch (e) {
        // expect
        expect(e).toBeInstanceOf(Error);
        expect(e.message).toBe("Authentication failed !");
      }

      // expect
      expect.hasAssertions();
    });

    it("should throw authentication error when cipher final fail", () => {
      // setup
      mockDecipherGcm.final.mockImplementationOnce(() => {
        throw new Error("Christmas is cancelled !");
      });

      // action
      try {
        service["decrypt"](mockEncryptKey, mockCipher);
      } catch (e) {
        // expect
        expect(e).toBeInstanceOf(Error);
        expect(e.message).toBe("Authentication failed !");
      }

      // expect
      expect.hasAssertions();
    });
  });

  describe("passwordHash", () => {
    const password = "securedPassword";
    const passwordSalt = "!&2Q?MT=BlM*XYr";
    const hashedPassword = "6d6f636b4465726976617465644b6579";
    const mockDerivatedKey = Buffer.from("mockDerivatedKey");

    beforeEach(() => {
      mockConfigService.get.mockReturnValueOnce({ passwordSalt });
    });

    it("should retrieve passwordSalt from config", async () => {
      // setup
      jest.spyOn(crypto, "pbkdf2").mockImplementationOnce(
        // mocking a native function

        (_password, _salt, _iterations, _keylen, _digest, callback) => {
          callback(undefined, mockDerivatedKey);
        },
      );

      // action
      await service.passwordHash(password);

      // expect
      expect(mockConfigService.get).toHaveBeenCalledTimes(1);
    });

    it("should reject with error PasswordHashFailure if the password is not generated", async () => {
      // setup
      const failure = new Error("password hash failed");
      jest.spyOn(crypto, "pbkdf2").mockImplementationOnce(
        // mocking a native function

        (_password, _salt, _iterations, _keylen, _digest, callback) => {
          callback(failure, undefined);
        },
      );

      // action / expect
      await expect(service.passwordHash(password)).rejects.toThrowError(
        PasswordHashFailure,
      );
    });
  });
});
