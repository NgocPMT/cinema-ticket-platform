import { Controller, Get, type INestApplication, UseGuards } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { Test, type TestingModule } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types.js";
import { AuthModule } from "../../src/auth/auth.module.js";
import { AuthService } from "../../src/auth/auth.service.js";
import type { AuthUser } from "../../src/auth/auth.types.js";
import { CurrentUser } from "../../src/auth/decorators/current-user.decorator.js";
import { Roles } from "../../src/auth/decorators/roles.decorator.js";
import { AuthGuard } from "../../src/auth/guards/auth.guard.js";
import { RolesGuard } from "../../src/auth/guards/roles.guard.js";
import { envSchema } from "../../src/config/env.schema.js";
import { DatabaseModule } from "../../src/database/database.module.js";

const managerUser: AuthUser = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "manager@cinema.local",
  role: "MANAGER",
  tenantId: "22222222-2222-4222-8222-222222222222",
};

const customerUser: AuthUser = {
  sub: "33333333-3333-4333-8333-333333333333",
  email: "customer@cinema.local",
  role: "CUSTOMER",
  tenantId: null,
};

@Controller("test-auth")
class TestAuthController {
  @UseGuards(AuthGuard)
  @Get("me")
  getMe(@CurrentUser() user: AuthUser) {
    return user;
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles("MANAGER")
  @Get("manager-only")
  getManagerOnly(@CurrentUser() user: AuthUser) {
    return { ok: true, sub: user.sub };
  }
}

describe("AuthGuard & RolesGuard (integration)", () => {
  let app: INestApplication<App>;
  let authService: AuthService;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          validationSchema: envSchema,
          envFilePath: [".env", "../../.env"],
        }),
        DatabaseModule,
        AuthModule,
      ],
      controllers: [TestAuthController],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    authService = app.get(AuthService);
  });

  afterEach(async () => {
    await app.close();
  });

  it("returns 401 when Authorization header is missing", async () => {
    await request(app.getHttpServer()).get("/test-auth/me").expect(401);
  });

  it("returns 401 when Authorization header does not use Bearer scheme", async () => {
    const token = await authService.signAccessToken(customerUser);

    await request(app.getHttpServer())
      .get("/test-auth/me")
      .set("Authorization", `Basic ${token}`)
      .expect(401);

    await request(app.getHttpServer())
      .get("/test-auth/me")
      .set("Authorization", "Bearer")
      .expect(401);
  });

  it("returns 401 when token is invalid or is a refresh token", async () => {
    await request(app.getHttpServer())
      .get("/test-auth/me")
      .set("Authorization", "Bearer invalid.token.value")
      .expect(401);

    const refreshToken = await authService.signRefreshToken(customerUser);
    await request(app.getHttpServer())
      .get("/test-auth/me")
      .set("Authorization", `Bearer ${refreshToken}`)
      .expect(401);
  });

  it("returns 200 and attaches the authenticated user for a valid access token", async () => {
    const token = await authService.signAccessToken(customerUser);

    const res = await request(app.getHttpServer())
      .get("/test-auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(res.body).toEqual(customerUser);
  });

  it("returns 403 when CUSTOMER accesses a MANAGER-only route", async () => {
    const token = await authService.signAccessToken(customerUser);

    await request(app.getHttpServer())
      .get("/test-auth/manager-only")
      .set("Authorization", `Bearer ${token}`)
      .expect(403);
  });

  it("returns 200 when MANAGER accesses a MANAGER-only route", async () => {
    const token = await authService.signAccessToken(managerUser);

    const res = await request(app.getHttpServer())
      .get("/test-auth/manager-only")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(res.body).toEqual({ ok: true, sub: managerUser.sub });
  });
});
