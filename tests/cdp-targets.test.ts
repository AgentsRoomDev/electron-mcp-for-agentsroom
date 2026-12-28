import { afterEach, describe, expect, it } from "vitest";
import { validateDebugEndpoint } from "../src/cdp/targets.js";

describe("validateDebugEndpoint", () => {
  const originalAllowRemote = process.env.ELECTRON_MCP_ALLOW_REMOTE_HOST;

  afterEach(() => {
    if (originalAllowRemote === undefined) {
      delete process.env.ELECTRON_MCP_ALLOW_REMOTE_HOST;
    } else {
      process.env.ELECTRON_MCP_ALLOW_REMOTE_HOST = originalAllowRemote;
    }
  });

  it("allows loopback hosts and valid ports", () => {
    expect(validateDebugEndpoint("127.0.0.1", 9222)).toEqual({ host: "127.0.0.1", port: 9222 });
    expect(validateDebugEndpoint("localhost", 9223)).toEqual({ host: "localhost", port: 9223 });
    expect(validateDebugEndpoint("::1", 9222)).toEqual({ host: "[::1]", port: 9222 });
  });

  it("rejects URL injection characters in host", () => {
    expect(() => validateDebugEndpoint("127.0.0.1/admin#", 9222)).toThrow(/Invalid Electron debug host/);
    expect(() => validateDebugEndpoint("user@127.0.0.1", 9222)).toThrow(/Invalid Electron debug host/);
  });

  it("rejects invalid ports", () => {
    expect(() => validateDebugEndpoint("127.0.0.1", 0)).toThrow(/Invalid Electron debug port/);
    expect(() => validateDebugEndpoint("127.0.0.1", 70000)).toThrow(/Invalid Electron debug port/);
  });

  it("rejects non-loopback hosts by default and allows them when explicitly opted in", () => {
    delete process.env.ELECTRON_MCP_ALLOW_REMOTE_HOST;
    expect(() => validateDebugEndpoint("169.254.169.254", 80)).toThrow(/non-loopback/);

    process.env.ELECTRON_MCP_ALLOW_REMOTE_HOST = "1";
    expect(validateDebugEndpoint("192.168.1.10", 9222)).toEqual({ host: "192.168.1.10", port: 9222 });
  });
});
