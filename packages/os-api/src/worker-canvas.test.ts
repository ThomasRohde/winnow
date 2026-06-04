import { describe, expect, it } from "vitest";
import { canvasRenderMessageSchema, wasmWorkerInitMessageSchema, wasmWorkerReadyMessageSchema } from "./schemas";
import { API_VERSION, PROTOCOL, PROTOCOL_VERSION } from "./protocol";

describe("worker and canvas protocol schemas", () => {
  it("accepts wasm worker ready and init messages", () => {
    expect(
      wasmWorkerReadyMessageSchema.parse({
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        type: "wasm.worker.ready",
        appId: "com.winnow.calculator",
        manifestVersion: 1,
        requestedApiVersion: API_VERSION,
        nonce: "nonce"
      })
    ).toMatchObject({ type: "wasm.worker.ready" });

    expect(
      wasmWorkerInitMessageSchema.parse({
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        type: "wasm.worker.init",
        wasmUrl: "http://127.0.0.1:5276/calculator.wasm",
        canvas: { width: 360, height: 520, dpr: 1 },
        os: {
          protocol: PROTOCOL,
          v: PROTOCOL_VERSION,
          type: "os.init",
          appId: "com.winnow.calculator",
          sessionId: "session",
          sessionSecret: "secret",
          apiVersion: API_VERSION,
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
        }
      })
    ).toMatchObject({ type: "wasm.worker.init" });
  });

  it("rejects malformed canvas render commands", () => {
    expect(() =>
      canvasRenderMessageSchema.parse({
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        type: "canvas.render",
        commands: [
          { op: "text", text: "<b>raw</b>", x: 10, y: 20, color: "#0f172a", font: "14px sans-serif" },
          { op: "line", x1: 0, y1: 0, x2: 40, y2: 40, stroke: "#2563eb", lineWidth: 1.5 },
          {
            op: "polyline",
            points: [
              { x: 0, y: 10 },
              { x: 12, y: 4 },
              { x: 24, y: 16 }
            ],
            stroke: "#2563eb",
            lineWidth: 2
          }
        ]
      })
    ).not.toThrow();

    expect(() =>
      canvasRenderMessageSchema.parse({
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        type: "canvas.render",
        commands: [{ op: "html", value: "<script>alert(1)</script>" }]
      })
    ).toThrow();

    expect(() =>
      canvasRenderMessageSchema.parse({
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        type: "canvas.render",
        commands: [
          {
            op: "polyline",
            points: Array.from({ length: 801 }, (_, index) => ({ x: index, y: index })),
            stroke: "#2563eb"
          }
        ]
      })
    ).toThrow();
  });
});
