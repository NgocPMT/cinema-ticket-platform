const PG_UNIQUE_VIOLATION = "23505";

interface PgErrorShape {
  code?: unknown;
  constraint?: unknown;
  cause?: unknown;
}

export interface PgErrorDetails {
  code: string;
  constraint: string | undefined;
}

function readPgErrorShape(error: unknown): PgErrorDetails | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const candidate = error as PgErrorShape;
  if (typeof candidate.code === "string") {
    return {
      code: candidate.code,
      constraint: typeof candidate.constraint === "string" ? candidate.constraint : undefined,
    };
  }

  return null;
}

export function getPgError(error: unknown): PgErrorDetails | null {
  const direct = readPgErrorShape(error);
  if (direct) {
    return direct;
  }

  if (typeof error === "object" && error !== null && "cause" in error) {
    return readPgErrorShape((error as PgErrorShape).cause);
  }

  return null;
}

export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const pgError = getPgError(error);
  if (!pgError || pgError.code !== PG_UNIQUE_VIOLATION) {
    return false;
  }

  return constraint ? pgError.constraint === constraint : true;
}
