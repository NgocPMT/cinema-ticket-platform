import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types.js";
import { vi } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { HealthService } from "../../src/health/health.service.js";

describe("HealthController (integration)", () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it("GET /health/live returns 200 ok", async () => {
    const res = await request(app.getHttpServer()).get("/health/live").expect(200);
    expect(res.body).toMatchObject({ status: "ok" });
  });

  it("GET /health/ready returns 200 ok with database up", async () => {
    const res = await request(app.getHttpServer()).get("/health/ready").expect(200);
    expect(res.body).toMatchObject({
      status: "ok",
      details: { database: { status: "up" } },
    });
  });

  it("GET /health/ready returns 503 when database check fails", async () => {
    vi.spyOn(app.get(HealthService), "isDatabaseHealthy").mockResolvedValueOnce({
      database: { status: "down", message: "connection refused", responseTime: 1 },
    });

    const res = await request(app.getHttpServer()).get("/health/ready").expect(503);
    expect(res.body).toMatchObject({
      status: "error",
      error: { database: { status: "down", message: "connection refused" } },
    });
  });
});
