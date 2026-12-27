import { GetObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../../src/config/env.schema.js";
import { S3StorageService } from "../../src/aws/s3-storage.service.js";

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(),
}));

describe("S3StorageService", () => {
  const mockedGetSignedUrl = vi.mocked(getSignedUrl);
  const presignClient = { name: "presign-client" } as unknown as S3Client;
  let service: S3StorageService;

  beforeEach(() => {
    mockedGetSignedUrl.mockReset();
    mockedGetSignedUrl.mockResolvedValue("https://signed.example.com/object");

    const config = new ConfigService<EnvConfig, true>({
      S3_POSTERS_BUCKET: "posters-bucket",
      S3_QR_BUCKET: "qr-bucket",
    } as EnvConfig);

    service = new S3StorageService(presignClient, config);
  });

  it("creates a presigned PUT URL for poster uploads using the presign client and default 300s TTL", async () => {
    const url = await service.createPosterUploadUrl({
      key: "posters/tenant-1/movie-1.png",
      contentType: "image/png",
    });

    expect(url).toBe("https://signed.example.com/object");
    expect(mockedGetSignedUrl).toHaveBeenCalledTimes(1);

    const [client, command, options] = mockedGetSignedUrl.mock.calls[0];
    expect(client).toBe(presignClient);
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toEqual({
      Bucket: "posters-bucket",
      Key: "posters/tenant-1/movie-1.png",
      ContentType: "image/png",
    });
    expect(options).toEqual({
      expiresIn: 300,
      signableHeaders: new Set(["content-type"]),
    });
  });

  it("creates a presigned GET URL for QR codes with custom TTL support", async () => {
    const url = await service.createQrDownloadUrl("qr/tenant-1/show-1/order-1.png", 600);

    expect(url).toBe("https://signed.example.com/object");
    expect(mockedGetSignedUrl).toHaveBeenCalledTimes(1);

    const [client, command, options] = mockedGetSignedUrl.mock.calls[0];
    expect(client).toBe(presignClient);
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(command.input).toEqual({
      Bucket: "qr-bucket",
      Key: "qr/tenant-1/show-1/order-1.png",
    });
    expect(options).toEqual({ expiresIn: 600 });
  });
});
