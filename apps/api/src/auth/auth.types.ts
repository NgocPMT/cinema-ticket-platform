import type { Role } from "@cinema/shared";

export interface AuthUser {
  sub: string;
  email: string;
  role: Role;
  tenantId: string | null;
}

export interface JwtPayload extends AuthUser {
  iat: number;
  exp: number;
}
