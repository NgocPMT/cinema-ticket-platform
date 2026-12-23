import {
  BadRequestException,
  Body,
  Controller,
  Get,
  type INestApplication,
  Post,
  Req,
} from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { Test, type TestingModule } from "@nestjs/testing";
import type { Request } from "express";
import request from "supertest";
import type { App } from "supertest/types.js";
import { z } from "zod";
import { envSchema } from "../../src/config/env.schema.js";
import { configureApp } from "../../src/setup-app.js";

const testBodySchema = z.object({
  seatId: z.string().min(2),
});

@Controller("probe")
class ProbeController {
  @Post("validate")
  validate(@Body({ schema: testBodySchema }) body: z.infer<typeof testBodySchema>) {
    return { seatId: body.seatId };
  }

  @Get("cookie")
  cookie(@Req() req: Request) {
    return { session: req.cookies?.session ?? null };
  }

  @Get("http-error")
  httpError() {
    throw new BadRequestException("Invalid request payload");
  }

  @Get("crash")
  crash() {
    throw new Error("Sensitive internal failure");
  }
}

describe("configureApp (integration)", () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          validationSchema: envSchema,
        }),
      ],
      controllers: [ProbeController],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it("validates request bodies with StandardSchemaValidationPipe", async () => {
    await request(app.getHttpServer())
      .post("/probe/validate")
      .send({ seatId: "A1" })
      .expect(201)
      .expect({ seatId: "A1" });

    const res = await request(app.getHttpServer())
      .post("/probe/validate")
      .send({ seatId: "" })
      .expect(400);

    expect(res.body).toMatchObject({
      statusCode: 400,
      path: "/probe/validate",
    });
    expect(res.body.timestamp).toEqual(expect.any(String));
  });

  it("parses cookies via cookie-parser", async () => {
    await request(app.getHttpServer())
      .get("/probe/cookie")
      .set("Cookie", ["session=abc123"])
      .expect(200)
      .expect({ session: "abc123" });
  });

  it("sets CORS headers for the configured origin with credentials", async () => {
    const res = await request(app.getHttpServer())
      .get("/probe/cookie")
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("formats HttpException responses consistently", async () => {
    const res = await request(app.getHttpServer()).get("/probe/http-error").expect(400);

    expect(res.body).toMatchObject({
      statusCode: 400,
      message: "Invalid request payload",
      path: "/probe/http-error",
    });
    expect(res.body.timestamp).toEqual(expect.any(String));
  });

  it("hides internal error details on unhandled exceptions", async () => {
    const res = await request(app.getHttpServer()).get("/probe/crash").expect(500);

    expect(res.body).toMatchObject({
      statusCode: 500,
      message: "Internal server error",
      path: "/probe/crash",
    });
    expect(JSON.stringify(res.body)).not.toContain("Sensitive internal failure");
  });
});
