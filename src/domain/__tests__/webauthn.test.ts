import { describe, expect, it } from "vitest";
import { resolveWebAuthnConfig } from "@/domain/webauthn";

describe("webauthn domain config", () => {
  it("falls back to BETTER_AUTH_URL hostname and origin when explicit overrides are omitted", () => {
    expect(
      resolveWebAuthnConfig({
        betterAuthUrl: "https://maewsave.example.com/",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "maewsave.example.com",
      origin: ["https://maewsave.example.com"],
    });
  });

  it("supports localhost with port from BETTER_AUTH_URL in development", () => {
    expect(
      resolveWebAuthnConfig({
        betterAuthUrl: "http://localhost:3000/api/auth",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "localhost",
      origin: ["http://localhost:3000"],
    });
  });

  it("prefers explicit rpId and origin trimmed without trailing slashes", () => {
    expect(
      resolveWebAuthnConfig({
        rpId: "  App.MaewSave.Example/  ",
        origin: "  https://app.maewsave.example/  ",
        betterAuthUrl: "https://auth.maewsave.example",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "app.maewsave.example",
      origin: ["https://app.maewsave.example"],
    });
  });

  it("ignores blank or whitespace-only overrides and falls back cleanly", () => {
    expect(
      resolveWebAuthnConfig({
        rpId: "   ",
        origin: "   ",
        betterAuthUrl: "https://preview.maewsave.example/",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "preview.maewsave.example",
      origin: ["https://preview.maewsave.example"],
    });
  });

  it("ignores invalid or non-http(s) URLs without throwing", () => {
    expect(
      resolveWebAuthnConfig({
        origin: "ftp://invalid.example.com",
        betterAuthUrl: "https://safe.example.com",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "safe.example.com",
      origin: ["https://safe.example.com"],
    });

    expect(
      resolveWebAuthnConfig({
        origin: "not-a-valid-url",
        betterAuthUrl: "not-a-url-either",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "localhost",
      origin: [],
    });

    expect(
      resolveWebAuthnConfig({
        betterAuthUrl: "javascript:alert(1)",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "localhost",
      origin: [],
    });

    expect(
      resolveWebAuthnConfig({
        betterAuthUrl: "   ",
      }),
    ).toEqual({
      rpName: "maewsave",
      rpID: "localhost",
      origin: [],
    });
  });
});
