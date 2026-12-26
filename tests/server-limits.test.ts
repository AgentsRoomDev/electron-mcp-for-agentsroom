import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runServer } from "../src/server.js";

const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: function () {
    return serverSide;
  },
}));

const client = new Client({ name: "test", version: "1" });
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ stop } = await runServer({ port: 1, lazy: true, eventLog: false }));
  await client.connect(clientSide);
});
afterAll(() => stop());

describe("the size of a tool call", () => {
  it("refuses an oversized call before checking each item", async () => {
    const answer = await client.callTool({ name: "click", arguments: { selector: "a", modifiers: Array(20_000).fill(0) } });
    expect(answer.isError).toBe(true);
    expect((answer.content as Array<{ text: string }>)[0]!.text).toContain("more than the maximum");
  });

  it("still names the wrong argument of a normal call", async () => {
    const answer = await client.callTool({ name: "click", arguments: { selector: 42 } });
    expect((answer.content as Array<{ text: string }>)[0]!.text).toContain("selector");
  });
});
