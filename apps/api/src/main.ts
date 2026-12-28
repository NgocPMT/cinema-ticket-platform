import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import type { EnvConfig } from "./config/env.schema.js";
import { configureApp } from "./setup-app.js";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const configService = app.get(ConfigService<EnvConfig, true>);
  const port = configService.get("PORT", { infer: true });
  await app.listen(port);
}
await bootstrap();
