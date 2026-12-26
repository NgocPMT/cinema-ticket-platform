process.env.NODE_ENV = "test";
process.env.CORS_ORIGIN ??= "http://localhost:5173";
process.env.DATABASE_URL ??= "postgresql://postgres:admin@127.0.0.1:5432/cinema-ticket";
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-must-be-at-least-32-chars";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-must-be-at-least-32-chars";
