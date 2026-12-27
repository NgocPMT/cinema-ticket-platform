import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { AuthService } from "../../src/auth/auth.service.js";
import type { AuthUser } from "../../src/auth/auth.types.js";
import type { EnvConfig } from "../../src/config/env.schema.js";
import type * as schema from "../../src/database/schema.js";

const ACCESS_SECRET = "a".repeat(32);
const REFRESH_SECRET = "b".repeat(32);

const sampleUser: AuthUser = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "manager@cinema.local",
  role: "MANAGER",
  tenantId: "22222222-2222-4222-8222-222222222222",
};

function createAuthService(
  overrides: Partial<Pick<EnvConfig, "JWT_ACCESS_SECRET" | "JWT_REFRESH_SECRET">> = {},
): AuthService {
  const config = new ConfigService<EnvConfig, true>({
    NODE_ENV: "test",
    PORT: 3000,
    CORS_ORIGIN: "http://localhost:5173",
    DATABASE_URL: "postgresql://postgres:admin@127.0.0.1:5432/cinema-ticket",
    JWT_ACCESS_SECRET: overrides.JWT_ACCESS_SECRET ?? ACCESS_SECRET,
    JWT_REFRESH_SECRET: overrides.JWT_REFRESH_SECRET ?? REFRESH_SECRET,
  });

  return new AuthService(new JwtService(), config, {} as NodePgDatabase<typeof schema>);
}

describe("AuthService", () => {
  describe("password hashing", () => {
    it("hashes password differently from plaintext and uses a random salt per call", async () => {
      const service = createAuthService();
      const first = await service.hashPassword("super-secret-password");
      const second = await service.hashPassword("super-secret-password");

      expect(first).not.toBe("super-secret-password");
      expect(second).not.toBe("super-secret-password");
      expect(first).not.toBe(second);
    });

    it("verifies a correct password and rejects an incorrect one", async () => {
      const service = createAuthService();
      const hash = await service.hashPassword("correct-horse-battery-staple");

      expect(await service.verifyPassword("correct-horse-battery-staple", hash)).toBe(true);
      expect(await service.verifyPassword("wrong-password", hash)).toBe(false);
    });

    it("returns false without throwing for malformed stored hashes", async () => {
      const service = createAuthService();

      for (const malformed of ["", "no-colon", ":only-hash", "only-salt:", "zz:not-hex"]) {
        expect(await service.verifyPassword("any-password", malformed)).toBe(false);
      }
    });
  });

  describe("jwt tokens", () => {
    it("signs and verifies an access token preserving user claims and 15m TTL", async () => {
      const service = createAuthService();
      const token = await service.signAccessToken(sampleUser);
      const payload = await service.verifyAccessToken(token);

      expect(payload).toMatchObject(sampleUser);
      expect(payload.exp - payload.iat).toBe(15 * 60);
    });

    it("signs and verifies a refresh token preserving user claims and 7d TTL", async () => {
      const service = createAuthService();
      const token = await service.signRefreshToken(sampleUser);
      const payload = await service.verifyRefreshToken(token);

      expect(payload).toMatchObject(sampleUser);
      expect(payload.exp - payload.iat).toBe(7 * 24 * 60 * 60);
    });

    it("rejects cross-secret token verification", async () => {
      const service = createAuthService();
      const accessToken = await service.signAccessToken(sampleUser);
      const refreshToken = await service.signRefreshToken(sampleUser);

      await expect(service.verifyRefreshToken(accessToken)).rejects.toThrow();
      await expect(service.verifyAccessToken(refreshToken)).rejects.toThrow();
    });

    it("rejects tokens signed with a different secret or expired tokens", async () => {
      const service = createAuthService();
      const otherService = createAuthService({
        JWT_ACCESS_SECRET: "c".repeat(32),
        JWT_REFRESH_SECRET: "d".repeat(32),
      });

      const forgedAccess = await otherService.signAccessToken(sampleUser);
      await expect(service.verifyAccessToken(forgedAccess)).rejects.toThrow();

      const jwt = new JwtService();
      const expiredToken = await jwt.signAsync(sampleUser, {
        secret: ACCESS_SECRET,
        expiresIn: -10,
      });
      await expect(service.verifyAccessToken(expiredToken)).rejects.toThrow();
    });
  });
});
