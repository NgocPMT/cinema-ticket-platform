import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { CookieOptions, Request, Response } from "express";
import type { EnvConfig } from "../config/env.schema.js";
import {
  type LoginInput,
  loginSchema,
  type RegisterCustomerInput,
  registerCustomerSchema,
  type RegisterManagerInput,
  registerManagerSchema,
} from "./auth.schemas.js";
import { AuthService } from "./auth.service.js";
import type { AuthResult, AuthUser, AuthUserResponse } from "./auth.types.js";
import { CurrentUser } from "./decorators/current-user.decorator.js";
import { AuthGuard } from "./guards/auth.guard.js";

const REFRESH_COOKIE_NAME = "refresh_token";
const DAYS_PER_WEEK = 7;
const HOURS_PER_DAY = 24;
const MINUTES_PER_HOUR = 60;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const REFRESH_COOKIE_MAX_AGE_MS =
  DAYS_PER_WEEK * HOURS_PER_DAY * MINUTES_PER_HOUR * SECONDS_PER_MINUTE * MS_PER_SECOND;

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

  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    const session = await this.authService.login(body);
    this.setRefreshCookie(res, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof refreshToken !== "string" || !refreshToken) {
      throw new UnauthorizedException("Missing refresh token");
    }

    const session = await this.authService.refreshSession(refreshToken);
    this.setRefreshCookie(res, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(REFRESH_COOKIE_NAME, this.getRefreshCookieBaseOptions());
  }

  @Get("me")
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthUser): AuthUserResponse {
    return {
      id: user.sub,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    };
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
