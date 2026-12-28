import { randomUUID } from "node:crypto";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { S3StorageService } from "../../src/aws/s3-storage.service.js";
import * as schema from "../../src/database/schema.js";
import { MoviesService } from "../../src/movies/movies.service.js";

describe("MoviesService (integration)", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let service: MoviesService;
  const createPosterUploadUrl = vi.fn();
  const createdTenantIds: string[] = [];

  async function createTenant(): Promise<string> {
    const [tenant] = await db
      .insert(schema.tenants)
      .values({ name: "Test Cinema", slug: `cinema-${randomUUID()}` })
      .returning({ id: schema.tenants.id });
    createdTenantIds.push(tenant.id);
    return tenant.id;
  }

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle({ client: pool, schema });
    service = new MoviesService(db, {
      createPosterUploadUrl,
    } as unknown as S3StorageService);
  });

  beforeEach(() => {
    createPosterUploadUrl.mockReset();
    createPosterUploadUrl.mockResolvedValue("https://s3.local/presigned-put");
  });

  afterEach(async () => {
    if (createdTenantIds.length > 0) {
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, createdTenantIds));
      createdTenantIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("generates a tenant-scoped poster upload key and presigned URL", async () => {
    const tenantId = await createTenant();
    const result = await service.createPosterUploadUrl(tenantId, {
      contentType: "image/jpeg",
      fileSizeBytes: 1024,
    });

    expect(result.uploadUrl).toBe("https://s3.local/presigned-put");
    expect(result.expiresInSeconds).toBe(300);
    expect(result.posterS3Key).toMatch(new RegExp(`^posters/${tenantId}/[0-9a-f-]+\\.jpg$`));
    expect(createPosterUploadUrl).toHaveBeenCalledWith({
      key: result.posterS3Key,
      contentType: "image/jpeg",
      expiresInSeconds: 300,
    });
  });

  it("creates, lists, and fetches movies scoped to the tenant", async () => {
    const tenantA = await createTenant();
    const tenantB = await createTenant();

    const movieA = await service.createMovie(tenantA, {
      title: "Dune: Part Two",
      description: "Arrakis",
      durationMinutes: 166,
      posterS3Key: `posters/${tenantA}/dune.png`,
    });
    await service.createMovie(tenantB, {
      title: "Other Movie",
      durationMinutes: 100,
    });

    const listA = await service.listMovies(tenantA);
    expect(listA).toHaveLength(1);
    expect(listA[0].id).toBe(movieA.id);
    expect(await service.getMovie(tenantA, movieA.id)).toMatchObject({
      id: movieA.id,
      tenantId: tenantA,
      title: "Dune: Part Two",
      posterS3Key: `posters/${tenantA}/dune.png`,
    });
    await expect(service.getMovie(tenantB, movieA.id)).rejects.toThrow(NotFoundException);
  });

  it("rejects posterS3Key belonging to another tenant on create and update", async () => {
    const tenantA = await createTenant();
    const tenantB = await createTenant();

    await expect(
      service.createMovie(tenantA, {
        title: "Stolen Poster",
        durationMinutes: 90,
        posterS3Key: `posters/${tenantB}/stolen.png`,
      }),
    ).rejects.toThrow(BadRequestException);

    const movieA = await service.createMovie(tenantA, {
      title: "Legit Movie",
      durationMinutes: 90,
    });

    await expect(
      service.updateMovie(tenantA, movieA.id, {
        posterS3Key: `posters/${tenantB}/stolen.png`,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("updates movies (refreshing updatedAt), handles cross-tenant 404, and deletes movies", async () => {
    const tenantA = await createTenant();
    const tenantB = await createTenant();
    const movie = await service.createMovie(tenantA, {
      title: "Original",
      durationMinutes: 100,
    });

    await new Promise((resolve) => setTimeout(resolve, 10));
    const updated = await service.updateMovie(tenantA, movie.id, {
      title: "Updated",
      posterS3Key: `posters/${tenantA}/new.webp`,
    });
    expect(updated.title).toBe("Updated");
    expect(updated.updatedAt.getTime()).toBeGreaterThan(movie.updatedAt.getTime());

    await expect(service.updateMovie(tenantB, movie.id, { title: "Hijacked" })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.deleteMovie(tenantB, movie.id)).rejects.toThrow(NotFoundException);
    await expect(service.deleteMovie(tenantA, randomUUID())).rejects.toThrow(NotFoundException);

    await service.deleteMovie(tenantA, movie.id);
    expect(await service.listMovies(tenantA)).toHaveLength(0);
  });
});
