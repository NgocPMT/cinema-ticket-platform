import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { EnvConfig } from "../config/env.schema.js";
import type { AuthUser, JwtPayload } from "./auth.types.js";

const scrypt = promisify(scryptCallback);

const SALT_BYTES = 16;
const KEY_LENGTH = 64;
const HEX_PATTERN = /^[0-9a-f]+$/i;

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL = "7d";

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly jwtService: JwtService,
    configService: ConfigService<EnvConfig, true>,
  ) {
    this.accessSecret = configService.get("JWT_ACCESS_SECRET", { infer: true });
    this.refreshSecret = configService.get("JWT_REFRESH_SECRET", { infer: true });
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
