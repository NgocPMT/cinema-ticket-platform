import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module.js";
import { envSchema } from "./config/env.schema.js";
import { DatabaseModule } from "./database/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { MoviesModule } from "./movies/movies.module.js";
import { RoomsModule } from "./rooms/rooms.module.js";
import { ShowtimesModule } from "./showtimes/showtimes.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env", "../../.env"],
      validationSchema: envSchema,
    }),
    DatabaseModule,
    AuthModule,
    HealthModule,
    MoviesModule,
    RoomsModule,
    ShowtimesModule,
  ],
})
export class AppModule {}
