import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../config/env.schema.js";
import { DYNAMODB_DOC_CLIENT, S3_CLIENT, S3_PRESIGN_CLIENT } from "./aws.tokens.js";
import { DynamoSeatService } from "./dynamo-seat.service.js";
import { S3StorageService } from "./s3-storage.service.js";

function createS3Client(
  configService: ConfigService<EnvConfig, true>,
  endpoint: string | undefined,
): S3Client {
  return new S3Client({
    region: configService.get("AWS_REGION", { infer: true }),
    forcePathStyle: configService.get("S3_FORCE_PATH_STYLE", { infer: true }),
    ...(endpoint ? { endpoint } : {}),
  });
}

@Module({
  providers: [
    {
      provide: S3_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvConfig, true>): S3Client =>
        createS3Client(configService, configService.get("AWS_ENDPOINT_URL", { infer: true })),
    },
    {
      provide: S3_PRESIGN_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvConfig, true>): S3Client =>
        createS3Client(
          configService,
          configService.get("S3_PUBLIC_ENDPOINT_URL", { infer: true }) ??
            configService.get("AWS_ENDPOINT_URL", { infer: true }),
        ),
    },
    {
      provide: DYNAMODB_DOC_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvConfig, true>): DynamoDBDocumentClient => {
        const endpoint = configService.get("AWS_ENDPOINT_URL", { infer: true });
        const client = new DynamoDBClient({
          region: configService.get("AWS_REGION", { infer: true }),
          ...(endpoint ? { endpoint } : {}),
        });
        return DynamoDBDocumentClient.from(client);
      },
    },
    S3StorageService,
    DynamoSeatService,
  ],
  exports: [S3_CLIENT, S3_PRESIGN_CLIENT, DYNAMODB_DOC_CLIENT, S3StorageService, DynamoSeatService],
})
export class AwsModule {}
