import {
  loginSchema,
  registerCustomerSchema,
  registerManagerSchema,
} from "../../src/auth/auth.schemas.js";

describe("registration schemas", () => {
  it("trims and lowercases valid email addresses", () => {
    expect(
      registerCustomerSchema.parse({ email: "  Customer@Cinema.Local ", password: "Password1!" })
        .email,
    ).toBe("customer@cinema.local");

    expect(
      registerManagerSchema.parse({
        email: "  Manager@Cinema.Local ",
        password: "Password1!",
        tenantName: "Grand Cinema",
        tenantSlug: "grand-cinema",
      }).email,
    ).toBe("manager@cinema.local");
  });

  it("rejects invalid emails and emails longer than 255 characters", () => {
    expect(
      registerCustomerSchema.safeParse({ email: "not-an-email", password: "Password1!" }).success,
    ).toBe(false);
    expect(
      registerCustomerSchema.safeParse({
        email: `${"a".repeat(250)}@b.com`,
        password: "Password1!",
      }).success,
    ).toBe(false);
  });

  it("enforces password length (8-128) and complexity (upper, lower, number, special)", () => {
    expect(
      registerCustomerSchema.safeParse({ email: "u@cinema.local", password: "Password1!" }).success,
    ).toBe(true);
    expect(
      registerCustomerSchema.safeParse({
        email: "u@cinema.local",
        password: `Aa1!${"x".repeat(124)}`,
      }).success,
    ).toBe(true);

    for (const password of [
      "Aa1!abc",
      `Aa1!${"x".repeat(125)}`,
      "password1!",
      "PASSWORD1!",
      "Password!!",
      "Password12",
    ]) {
      expect(registerCustomerSchema.safeParse({ email: "u@cinema.local", password }).success).toBe(
        false,
      );
      expect(
        registerManagerSchema.safeParse({
          email: "m@cinema.local",
          password,
          tenantName: "Grand Cinema",
          tenantSlug: "grand-cinema",
        }).success,
      ).toBe(false);
    }

    for (const special of ["!", "@", "#", "$", "%", "^", "&", "*", "_", "-", "+", "="]) {
      expect(
        registerCustomerSchema.safeParse({ email: "u@cinema.local", password: `Abcdef1${special}` })
          .success,
      ).toBe(true);
    }
  });

  it("validates tenantName and tenantSlug on manager registration", () => {
    const parsed = registerManagerSchema.parse({
      email: "m@cinema.local",
      password: "Password1!",
      tenantName: "  Grand Cinema  ",
      tenantSlug: "grand-cinema-1",
    });
    expect(parsed.tenantName).toBe("Grand Cinema");
    expect(parsed.tenantSlug).toBe("grand-cinema-1");

    expect(
      registerManagerSchema.safeParse({
        email: "m@cinema.local",
        password: "Password1!",
        tenantName: " A ",
        tenantSlug: "grand-cinema",
      }).success,
    ).toBe(false);
    expect(
      registerManagerSchema.safeParse({
        email: "m@cinema.local",
        password: "Password1!",
        tenantName: "A".repeat(121),
        tenantSlug: "grand-cinema",
      }).success,
    ).toBe(false);

    for (const tenantSlug of ["a", "Grand-Cinema", "grand_cinema", "-grand", "grand-", "a--b"]) {
      expect(
        registerManagerSchema.safeParse({
          email: "m@cinema.local",
          password: "Password1!",
          tenantName: "Grand Cinema",
          tenantSlug,
        }).success,
      ).toBe(false);
    }
  });

  it("rejects injected role or tenantId fields", () => {
    expect(
      registerCustomerSchema.safeParse({
        email: "c@cinema.local",
        password: "Password1!",
        role: "MANAGER",
      }).success,
    ).toBe(false);
    expect(
      registerManagerSchema.safeParse({
        email: "m@cinema.local",
        password: "Password1!",
        tenantName: "Grand Cinema",
        tenantSlug: "grand-cinema",
        tenantId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });

  it("normalizes email and allows login without registration complexity rules", () => {
    expect(loginSchema.parse({ email: "  User@Cinema.Local  ", password: "oldpassword" })).toEqual({
      email: "user@cinema.local",
      password: "oldpassword",
    });
    expect(loginSchema.safeParse({ email: "not-an-email", password: "Password1!" }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: "user@cinema.local", password: "" }).success).toBe(false);
  });
});
