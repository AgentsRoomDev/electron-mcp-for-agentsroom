import { EventEmitter } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runServer } from "../src/server.js";

/** The Electron app: the windows on its debugging port, and the connections opened to it. */
const app = vi.hoisted(() => ({ windows: [] as string[], connections: [] as Array<{ emit(event: string): boolean }> }));
const transport = vi.hoisted(() => ({ serverSide: undefined as unknown }));

vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: function () {
    return transport.serverSide;
  },
}));

vi.mock("chrome-remote-interface", () => ({
  default: async () => {
    const enable = async (): Promise<void> => undefined;
    const connection = Object.assign(new EventEmitter(), {
      Page: { enable },
      DOM: { enable },
      Runtime: { enable, consoleAPICalled: () => undefined, evaluate: async () => ({ result: { value: {} } }) },
      Log: { enable, entryAdded: () => undefined },
      close: async () => undefined,
    });
    app.connections.push(connection);
    return connection;
  },
}));

const listWindows = async (): Promise<Response> => {
  if (app.windows.length === 0) throw new Error("ECONNREFUSED");
  return Response.json(app.windows.map((id) => ({ id, type: "page", url: `file:///${id}.html` })));
};

const startApp = (...windows: string[]): void => {
  app.windows = windows;
};
const stopApp = (): void => {
  app.windows = [];
  app.connections.at(-1)!.emit("disconnect");
};

let client: Client;
let stop: () => Promise<void>;

async function call(name: string, args: Record<string, unknown> = {}): Promise<{ isError: boolean; body: Record<string, any> }> {
  const answer = await client.callTool({ name, arguments: args });
  const [{ text }] = answer.content as [{ text: string }];
  return { isError: answer.isError === true, body: JSON.parse(text) };
}

const attachedWindow = async (): Promise<unknown> => (await call("get_state")).body.target?.id;

beforeEach(async () => {
  vi.stubGlobal("fetch", listWindows);
  app.connections = [];
  startApp("first");
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  transport.serverSide = serverSide;
  ({ stop } = await runServer({ port: 9223, waitForTargetMs: 300, eventLog: false }));
  client = new Client({ name: "test", version: "1" });
  await client.connect(clientSide);
});
afterEach(async () => {
  await stop();
  vi.unstubAllGlobals();
});

describe("after the app restarts", () => {
  it("attaches again on the next call, every time", async () => {
    expect(await attachedWindow()).toBe("first");
    for (const window of ["second", "third"]) {
      stopApp();
      startApp(window);
      expect(await attachedWindow()).toBe(window);
    }
    expect(app.connections).toHaveLength(3);
  });

  it("opens one connection for calls made at the same time", async () => {
    stopApp();
    startApp("second");
    expect(await Promise.all([attachedWindow(), attachedWindow(), attachedWindow()])).toEqual(["second", "second", "second"]);
    expect(app.connections).toHaveLength(2);
  });

  it("says the app is not running while it is closed, then attaches once it is back", async () => {
    stopApp();
    const { isError, body } = await call("get_state");
    expect(isError).toBe(true);
    expect(body).toMatchObject({ code: "NOT_CONNECTED", message: expect.stringContaining("Is the app running") });
    startApp("second");
    expect(await attachedWindow()).toBe("second");
  });
});

describe("switch_target", () => {
  it("attaches again after a restart, even from a window chosen by its id", async () => {
    startApp("first", "settings");
    await call("switch_target", { targetId: "settings" });
    expect(await attachedWindow()).toBe("settings");
    stopApp();
    startApp("second");
    expect(await attachedWindow()).toBe("second");
  });

  it("keeps the current window when the id does not exist", async () => {
    expect((await call("switch_target", { targetId: "nope" })).body.code).toBe("NO_TARGET");
    expect(await attachedWindow()).toBe("first");
    expect(app.connections).toHaveLength(1);
  });
});
