import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { ConflictException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectDrizzle } from "@nestjs/drizzle";
import { JwtService } from "@nestjs/jwt";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { EnvConfig } from "../config/env.schema.js";
import { getPgError, isUniqueViolation } from "../database/pg-errors.js";
import * as schema from "../database/schema.js";
import type { RegisterCustomerInput, RegisterManagerInput } from "./auth.schemas.js";
import type { AuthSession, AuthUser, AuthUserResponse, JwtPayload } from "./auth.types.js";

const scrypt = promisify(scryptCallback);

const SALT_BYTES = 16;
const KEY_LENGTH = 64;
const HEX_PATTERN = /^[0-9a-f]+$/i;

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL = "7d";

type UserRecord = typeof schema.users.$inferSelect;

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly jwtService: JwtService,
    configService: ConfigService<EnvConfig, true>,
    @InjectDrizzle() private readonly db: NodePgDatabase<typeof schema>,
  ) {
    this.accessSecret = configService.get("JWT_ACCESS_SECRET", { infer: true });
    this.refreshSecret = configService.get("JWT_REFRESH_SECRET", { infer: true });
  }

  async registerManager(input: RegisterManagerInput): Promise<AuthSession> {
    const passwordHash = await this.hashPassword(input.password);

    try {
      const user = await this.db.transaction(async (tx) => {
        const [tenant] = await tx
          .insert(schema.tenants)
          .values({
            name: input.tenantName,
            slug: input.tenantSlug,
          })
          .returning({ id: schema.tenants.id });

        const [createdUser] = await tx
          .insert(schema.users)
          .values({
            email: input.email,
            passwordHash,
            role: "MANAGER",
            tenantId: tenant.id,
          })
          .returning();

        return createdUser;
      });

      return this.createSession(user);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const constraint = getPgError(error)?.constraint;
        if (constraint === "tenants_slug_uidx") {
          throw new ConflictException("Tenant slug is already in use");
        }
        throw new ConflictException("Email is already in use");
      }
      throw error;
    }
  }

  async registerCustomer(input: RegisterCustomerInput): Promise<AuthSession> {
    const passwordHash = await this.hashPassword(input.password);

    try {
      const [user] = await this.db
        .insert(schema.users)
        .values({
          email: input.email,
          passwordHash,
          role: "CUSTOMER",
          tenantId: null,
        })
        .returning();

      return this.createSession(user);
    } catch (error) {
      if (isUniqueViolation(error, "users_email_uidx") || isUniqueViolation(error)) {
        throw new ConflictException("Email is already in use");
      }
      throw error;
    }
  }

  private async createSession(user: UserRecord): Promise<AuthSession> {
    const claims: AuthUser = {
      sub: user.id,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(claims),
      this.signRefreshToken(claims),
    ]);

    return {
      accessToken,
      refreshToken,
      user: this.toUserResponse(user),
    };
  }

  private toUserResponse(user: UserRecord): AuthUserResponse {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    };
  }

  async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES).toString("hex");
    const derived = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
    return `${salt}:${derived.toString("hex")}`;
  }

  async verifyPassword(password: string, storedHash: string): Promise<boolean> {
    const parts = storedHash.split(":");
    if (parts.length !== 2) {
      return false;
    }

    const [salt, hashHex] = parts;
    if (!salt || !hashHex || !HEX_PATTERN.test(salt) || !HEX_PATTERN.test(hashHex)) {
      return false;
    }

    const expected = Buffer.from(hashHex, "hex");
    if (expected.length !== KEY_LENGTH) {
      return false;
    }

    const derived = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
    return timingSafeEqual(derived, expected);
  }

  signAccessToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(user, {
      secret: this.accessSecret,
      expiresIn: ACCESS_TOKEN_TTL,
    });
  }

  signRefreshToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(user, {
      secret: this.refreshSecret,
      expiresIn: REFRESH_TOKEN_TTL,
    });
  }

  verifyAccessToken(token: string): Promise<JwtPayload> {
    return this.jwtService.verifyAsync<JwtPayload>(token, {
      secret: this.accessSecret,
    });
  }

  verifyRefreshToken(token: string): Promise<JwtPayload> {
    return this.jwtService.verifyAsync<JwtPayload>(token, {
      secret: this.refreshSecret,
    });
  }
}
