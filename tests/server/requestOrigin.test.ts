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

  it.each([
    ["GHOVAS.Example", "https://ghovas.example", true],
    ["ghovas.example:80", "http://ghovas.example", true],
    ["ghovas.example:443", "https://ghovas.example", true],
    ["ghovas.example:80", "https://ghovas.example", false],
    ["ghovas.example:8443", "https://ghovas.example", false],
    ["GHOVAS.example:8443", "https://ghovas.example:8443", true],
    ["[2001:DB8:0::1]:443", "https://[2001:db8::1]", true],
    ["[::1]:8080", "http://[::1]:8081", false],
  ] as const)("compares %s with %s", (authority, origin, expected) => {
    expect(isAllowedOrigin(new Headers({ host: authority, origin }))).toBe(expected);
    const headers = new Headers({ origin, "x-forwarded-host": "inner, " + authority });
    expect(isAllowedOrigin(headers)).toBe(expected);
  });

  it.each([
    "user@example.com",
    "example.com/",
    "example.com\\path",
    "example.com?query",
    "example.com#fragment",
    "exa\tmple.com",
    "example.com:",
    "example.com:bad",
    "example.com:65536",
    "[::1",
  ])("rejects malformed authority %j", (authority) => {
    const origin = "https://example.com";
    for (const name of ["host", "x-forwarded-host"]) {
      expect(isAllowedOrigin(new Headers({ origin, [name]: authority }))).toBe(false);
    }
  });
});
