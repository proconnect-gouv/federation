import { CachedOrganizationService } from "#libs/cached-organization";
import { ConfigService } from "#libs/config";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import { ApiEntrepriseConnectionError } from "@proconnect-gouv/proconnect.api_entreprise/types";
import { IdentityFromIdpDto } from "../dto/identity-from-idp.dto";
import {
  ApiEntrepriseConnectionException,
  InvalidIdentityException,
} from "../exceptions";
import { IdentitySanitizer } from "./identity.sanitizer";

jest.mock("#libs/logger");
jest.mock("#libs/config");
jest.mock("#libs/identity-provider-adapter-mongo");
jest.mock("#libs/api-entreprise");
jest.mock("#libs/cached-organization");

describe("IdentitySanitizer", () => {
  let identitySanitizer: IdentitySanitizer;
  let logger = {
    error: jest.fn(),
    debug: jest.fn(),
  } as unknown as LoggerService;
  let identityProvider: IdentityProviderAdapterMongoService;
  let config: ConfigService;
  let cachedOrganizationService: CachedOrganizationService;

  beforeEach(() => {
    identityProvider = new IdentityProviderAdapterMongoService(
      null,
      null,
      null,
      logger,
      null,
    );
    cachedOrganizationService = new CachedOrganizationService(
      null,
      null,
      null,
      null,
    );
    cachedOrganizationService.computeRoles = jest.fn();
    cachedOrganizationService.getCachedOrganizationBySiret = jest.fn();
    config = new ConfigService({ config: {}, schema: {} } as any);
    config.get = jest
      .fn()
      .mockReturnValue({ supportEmail: "pc-support@test.com" });
    identitySanitizer = new IdentitySanitizer(
      logger,
      identityProvider,
      config,
      cachedOrganizationService,
    );
  });

  describe("getValidatedIdentityFromIdp", () => {
    beforeEach(() => {
      jest
        .spyOn(identityProvider, "getById")
        .mockResolvedValue({ supportEmail: "support@test.com" } as any);
    });

    it("should throw InvalidIdentityException when validation fails", async () => {
      const invalidIdentity = {
        sub: "",
        email: "invalid",
        given_name: "",
        usual_name: "",
        uid: "",
      };
      const idpId = "idp1";

      await expect(
        identitySanitizer.getValidatedIdentityFromIdp(invalidIdentity, idpId),
      ).rejects.toThrow(InvalidIdentityException);
    });
  });

  describe("transformIdentity", () => {
    beforeEach(() => {
      jest
        .spyOn(identityProvider, "getById")
        .mockResolvedValue({ siret: "12345678900007" } as any);
    });

    it("should transform identity and return IdentityForSpDto object", async () => {
      const idpId = "idp1";
      const sub = "sub123";
      const acr = "acr1";
      const identityFromIdp = {
        aud: "aud123",
        email: "test@test.com",
        extra: "extra",
        given_name: "John",
        sub: "123",
        uid: "UID123",
        usual_name: "Doe",
      };

      const result = await identitySanitizer.transformIdentity(
        identityFromIdp as IdentityFromIdpDto,
        idpId,
        sub,
        acr,
      );

      expect(result).toEqual({
        custom: { extra: "extra" },
        email: "test@test.com",
        given_name: "John",
        idp_acr: acr,
        idp_id: idpId,
        siret: "12345678900007",
        sub,
        uid: "UID123",
        usual_name: "Doe",
        roles: ["agent_public"],
      });
    });

    it("should handle error when getCachedOrganizationBySiret throws", async () => {
      const idpId = "idp1";
      const sub = "sub123";
      const acr = "acr1";
      const identityFromIdp = {
        sub: "123",
        email: "test@test.com",
        given_name: "John",
        usual_name: "Doe",
        uid: "UID123",
        siret: "12345678900007",
      };

      identityProvider.getById = jest
        .fn()
        .mockResolvedValue({ siret: "12345678900007" } as any);

      config.get = jest.fn().mockReturnValue({
        featureFetchOrganizationData: true,
      });

      const error = new Error("Organization fetch failed");
      (
        cachedOrganizationService.getCachedOrganizationBySiret as jest.Mock
      ).mockRejectedValue(error);

      const result = await identitySanitizer.transformIdentity(
        identityFromIdp as IdentityFromIdpDto,
        idpId,
        sub,
        acr,
      );

      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "identity-sanitizer-cached-organization-error",
        }),
      );
      expect(result.roles).toEqual([]);
    });

    it("should throw ApiEntrepriseConnectionException when getCachedOrganizationBySiret throws an ApiEntrepriseConnectionError", async () => {
      const idpId = "idp1";
      const sub = "sub123";
      const acr = "acr1";
      const identityFromIdp = {
        sub: "123",
        email: "test@test.com",
        given_name: "John",
        usual_name: "Doe",
        uid: "UID123",
        siret: "12345678900007",
      };

      config.get = jest.fn().mockReturnValue({
        featureFetchOrganizationData: true,
      });

      const connectionError = new ApiEntrepriseConnectionError(
        "connection failed",
      );
      (
        cachedOrganizationService.getCachedOrganizationBySiret as jest.Mock
      ).mockRejectedValue(connectionError);

      await expect(
        identitySanitizer.transformIdentity(
          identityFromIdp as IdentityFromIdpDto,
          idpId,
          sub,
          acr,
        ),
      ).rejects.toThrow(ApiEntrepriseConnectionException);

      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "identity-sanitizer-cached-organization-error",
          cachedOrganizationErrorType: "ApiEntrepriseConnectionError",
        }),
      );
    });

    it("should not throw InvalidIdentityException when phone number is invalid", async () => {
      const idpId = "idp1";
      const sub = "sub123";
      const acr = "acr1";
      const identityFromIdp = {
        sub: "123",
        email: "test@test.com",
        given_name: "John",
        usual_name: "Doe",
        uid: "UID123",
        phone_number: "",
      };

      const result = await identitySanitizer.transformIdentity(
        identityFromIdp as IdentityFromIdpDto,
        idpId,
        sub,
        acr,
      );

      expect(result.phone_number).toBeUndefined();
    });

    it("should throw InvalidIdentityException when siret is missing and no default is provided", async () => {
      const idpId = "idp1";
      const sub = "sub123";
      const acr = "acr1";
      const identityFromIdp = {
        sub: "123",
        email: "test@test.com",
        given_name: "John",
        usual_name: "Doe",
        uid: "UID123",
      };

      jest
        .spyOn(identityProvider, "getById")
        .mockResolvedValue({ siret: null } as any);

      await expect(
        identitySanitizer.transformIdentity(
          identityFromIdp as IdentityFromIdpDto,
          idpId,
          sub,
          acr,
        ),
      ).rejects.toThrow(InvalidIdentityException);
    });
  });
});
