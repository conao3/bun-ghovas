import { describe, expect, it } from "vitest";
import { resolveHost } from "../../src/server/host";

describe("resolveHost", () => {
  it("defaults to loopback when HOST is unset or empty", () => {
    expect(resolveHost(undefined)).toBe("127.0.0.1");
    expect(resolveHost("")).toBe("127.0.0.1");
  });

  it("preserves explicit HOST values", () => {
    expect(resolveHost("0.0.0.0")).toBe("0.0.0.0");
    expect(resolveHost("192.0.2.1")).toBe("192.0.2.1");
  });
});
