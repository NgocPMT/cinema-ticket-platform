import { type INestApplication, StandardSchemaValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import cookieParser from "cookie-parser";
import type { EnvConfig } from "./config/env.schema.js";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter.js";

export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService<EnvConfig, true>);
  const corsOrigin = configService.get("CORS_ORIGIN", { infer: true });

  app.use(cookieParser());
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
}
