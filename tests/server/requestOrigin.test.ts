import { describe, expect, it } from "vitest";
import { isAllowedOrigin } from "../../src/server/requestOrigin";

describe("isAllowedOrigin", () => {
  it.each([
    [{ host: "localhost:3000" }, true],
    [{ host: "localhost:3000", origin: "http://localhost:3000" }, true],
    [{ host: "ghovas.example", origin: "https://ghovas.example" }, true],
    [
      {
        host: "127.0.0.1:3000",
        "x-forwarded-host": "ghovas.example, inner",
        origin: "https://ghovas.example",
      },
      true,
    ],
    [{ host: "localhost:3000", origin: "https://evil.example" }, false],
    [{ host: "localhost:3000", origin: "http://localhost:4000" }, false],
    [{ host: "localhost:3000", origin: "null" }, false],
    [{ origin: "file://" }, false],
  ])("evaluates %j as %s", (headers, expected) => {
    expect(isAllowedOrigin(new Headers(headers as Record<string, string>))).toBe(expected);
  });
});
