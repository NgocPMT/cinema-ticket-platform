import { GetObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../config/env.schema.js";
import { S3_PRESIGN_CLIENT } from "./aws.tokens.js";

export const DEFAULT_PRESIGN_TTL_SECONDS = 300;

export interface PosterUploadUrlParams {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}

@Injectable()
export class S3StorageService {
  private readonly postersBucket: string;
  private readonly qrBucket: string;

  constructor(
    @Inject(S3_PRESIGN_CLIENT) private readonly presignClient: S3Client,
    configService: ConfigService<EnvConfig, true>,
  ) {
    this.postersBucket = configService.get("S3_POSTERS_BUCKET", { infer: true });
    this.qrBucket = configService.get("S3_QR_BUCKET", { infer: true });
  }

  createPosterUploadUrl(params: PosterUploadUrlParams): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.postersBucket,
      Key: params.key,
      ContentType: params.contentType,
    });

    return getSignedUrl(this.presignClient, command, {
      expiresIn: params.expiresInSeconds ?? DEFAULT_PRESIGN_TTL_SECONDS,
      signableHeaders: new Set(["content-type"]),
    });
  }

  createQrDownloadUrl(
    key: string,
    expiresInSeconds = DEFAULT_PRESIGN_TTL_SECONDS,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.qrBucket,
      Key: key,
    });

    return getSignedUrl(this.presignClient, command, {
      expiresIn: expiresInSeconds,
    });
  }
}
