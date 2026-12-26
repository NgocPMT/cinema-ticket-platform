import { HealthIndicatorService } from "@nestjs/terminus";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { vi } from "vitest";
import { HealthService } from "../../src/health/health.service.js";

describe("HealthService", () => {
  it("returns up status when database responds to select 1", async () => {
    const execute = vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] });
    const db = { execute } as unknown as NodePgDatabase;
    const service = new HealthService(new HealthIndicatorService(), db);

    const result = await service.isDatabaseHealthy("database");

    expect(execute).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ database: { status: "up" } });
  });

  it("returns down status when database query throws", async () => {
    const db = {
      execute: vi.fn().mockRejectedValue(new Error("connection refused")),
    } as unknown as NodePgDatabase;
    const service = new HealthService(new HealthIndicatorService(), db);

    const result = await service.isDatabaseHealthy("database");

    expect(result.database.status).toBe("down");
  });
});
