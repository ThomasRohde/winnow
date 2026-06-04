import { PROTOCOL, PROTOCOL_VERSION, type OsInitMessage, type OsResponse } from "@winnow/os-api";
import { describe, expect, it } from "vitest";
import { createWinnowClient } from "./rpc-client";

describe("createWinnowClient", () => {
  it("correlates RPC responses over a MessageChannel", async () => {
    const { port1, port2 } = new MessageChannel();
    const init: OsInitMessage = {
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "os.init",
      appId: "com.winnow.notepad",
      sessionId: "session-1",
      sessionSecret: "secret",
      apiVersion: "1.0.0",
      grantedPermissions: ["window:control:self"],
      launchContext: { reason: "user-launch" },
      theme: {
        mode: "light",
        accent: "#2563eb",
        colors: {
          bg: "#ffffff",
          surface: "#f8fafc",
          text: "#0f172a",
          subtext: "#475569",
          border: "#cbd5e1",
          accent: "#2563eb",
          danger: "#dc2626"
        },
        radius: { sm: 4, md: 6, lg: 8 },
        density: "comfortable",
        motion: "full",
        fontFamily: "Arial, sans-serif"
      },
      locale: "en-US"
    };
    const client = createWinnowClient(init, port1, 500);

    const methods: string[] = [];
    port2.onmessage = (event: MessageEvent<any>) => {
      methods.push(event.data.method);
      const response: OsResponse = {
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        kind: "response",
        id: event.data.id,
        ok: true,
        result: event.data.method === "fs.readText" ? "saved content" : undefined
      };
      port2.postMessage(response);
    };
    port1.start();
    port2.start();

    await expect(client.window.setTitle("Untitled - Notepad")).resolves.toBeUndefined();
    await expect(client.fs.readText("Documents:/notepad.txt")).resolves.toBe("saved content");
    expect(methods).toEqual(["window.setTitle", "fs.readText"]);
  });
});
