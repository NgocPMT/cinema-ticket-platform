import { Body, Controller, Post, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { CookieOptions, Response } from "express";
import type { EnvConfig } from "../config/env.schema.js";
import {
  type RegisterCustomerInput,
  registerCustomerSchema,
  type RegisterManagerInput,
  registerManagerSchema,
} from "./auth.schemas.js";
import { AuthService } from "./auth.service.js";
import type { AuthResult } from "./auth.types.js";

const REFRESH_COOKIE_NAME = "refresh_token";
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

@Controller("auth")
export class AuthController {
  private readonly isProduction: boolean;

  constructor(
    private readonly authService: AuthService,
    configService: ConfigService<EnvConfig, true>,
  ) {
    this.isProduction = configService.get("NODE_ENV", { infer: true }) === "production";
  }

  @Post("register-manager")
  async registerManager(
    @Body({ schema: registerManagerSchema }) body: RegisterManagerInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    const session = await this.authService.registerManager(body);
    this.setRefreshCookie(res, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post("register-customer")
  async registerCustomer(
    @Body({ schema: registerCustomerSchema }) body: RegisterCustomerInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    const session = await this.authService.registerCustomer(body);
    this.setRefreshCookie(res, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  private getRefreshCookieBaseOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: "lax",
      secure: this.isProduction,
      path: "/auth",
    };
  }

  private setRefreshCookie(res: Response, token: string): void {
    res.cookie(REFRESH_COOKIE_NAME, token, {
      ...this.getRefreshCookieBaseOptions(),
      maxAge: REFRESH_COOKIE_MAX_AGE_MS,
    });
  }
}
