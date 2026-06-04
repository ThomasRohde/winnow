import {
  PROTOCOL,
  PROTOCOL_VERSION,
  canvasKeyEventSchema,
  canvasPointerEventSchema,
  canvasRenderMessageSchema,
  type CanvasCommand,
  type CanvasInfo,
  type ThemeTokens
} from "@winnow/os-api";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import type { AppManifest } from "@winnow/app-manifest";
import type { LaunchContext } from "@winnow/os-api";
import type { RpcDispatcher } from "../services/rpc-dispatcher";
import type { WindowLifecycle } from "../state/window-manager";
import { WorkerBridgeSession } from "./worker-bridge-session";

export interface WorkerAppHostProps {
  manifest: AppManifest;
  entryUrl?: string;
  wasmUrl?: string;
  windowId: string;
  theme: ThemeTokens;
  launchContext?: LaunchContext;
  dispatcher: RpcDispatcher;
  onLifecycleChange(lifecycle: WindowLifecycle, statusMessage?: string): void;
}

export function WorkerAppHost({ manifest, entryUrl, wasmUrl, windowId, theme, launchContext, dispatcher, onLifecycleChange }: WorkerAppHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sessionRef = useRef<WorkerBridgeSession | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const lastCommandsRef = useRef<CanvasCommand[]>([]);
  const lifecycleRef = useRef(onLifecycleChange);
  const [status, setStatus] = useState("Launching");
  const [renderCount, setRenderCount] = useState(0);
  const [pointerCount, setPointerCount] = useState(0);
  const [keyCount, setKeyCount] = useState(0);

  useEffect(() => {
    lifecycleRef.current = onLifecycleChange;
  }, [onLifecycleChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const activeCanvas = canvas;

    let alive = true;
    let adapterUrl: string | null = null;
    const controller = new AbortController();

    const resize = () => {
      const info = measureCanvas(activeCanvas, manifest);
      activeCanvas.width = Math.max(1, Math.floor(info.width * info.dpr));
      activeCanvas.height = Math.max(1, Math.floor(info.height * info.dpr));
      activeCanvas.style.width = `${info.width}px`;
      activeCanvas.style.height = `${info.height}px`;
      renderCommands(activeCanvas, lastCommandsRef.current, info.dpr);
      return info;
    };

    let canvasInfo = resize();
    const observer = new ResizeObserver(() => {
      canvasInfo = resize();
    });
    observer.observe(activeCanvas);

    lifecycleRef.current("handshaking", "Waiting for worker ready");
    void startWorker();

    async function startWorker() {
      try {
        const resolvedEntryUrl = new URL(entryUrl ?? manifest.entry.url, window.location.href);
        const resolvedWasmUrl = wasmUrl ?? withVersionQuery(new URL("calculator.wasm", resolvedEntryUrl), manifest.version);
        const response = await fetch(resolvedEntryUrl, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error(`Worker adapter fetch failed with HTTP ${response.status}.`);
        const source = await response.text();
        if (!alive) return;
        adapterUrl = URL.createObjectURL(new Blob([`${source}\n//# sourceURL=${resolvedEntryUrl.toString()}`], { type: "text/javascript" }));
        const worker = new Worker(adapterUrl, { name: manifest.id });
        workerRef.current = worker;
        const session = new WorkerBridgeSession({
          worker,
          manifest,
          windowId,
          theme,
          locale: navigator.language,
          launchContext: launchContext ?? { reason: "user-launch" },
          dispatcher,
          wasmUrl: resolvedWasmUrl,
          canvas: canvasInfo,
          onConnected: () => {
            setStatus("Connected");
            lifecycleRef.current("active");
          },
          onCrashed: (reason) => {
            setStatus(reason);
            lifecycleRef.current("crashed", reason);
          }
        });
        sessionRef.current = session;
        worker.onmessage = (event) => {
          if (session.handleWorkerMessage(event)) return;
          const render = canvasRenderMessageSchema.safeParse(event.data);
          if (!render.success) return;
          lastCommandsRef.current = render.data.commands;
          renderCommands(activeCanvas, render.data.commands, canvasInfo.dpr);
          setRenderCount((count) => count + 1);
        };
        worker.onerror = () => {
          setStatus("Worker failed");
          lifecycleRef.current("crashed", "Worker failed");
        };
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : "Worker failed";
          setStatus(message);
          lifecycleRef.current("crashed", message);
        }
      }
    }

    return () => {
      alive = false;
      controller.abort();
      observer.disconnect();
      sessionRef.current?.close();
      sessionRef.current = null;
      workerRef.current?.terminate();
      workerRef.current = null;
      if (adapterUrl) URL.revokeObjectURL(adapterUrl);
    };
  }, [dispatcher, entryUrl, launchContext, manifest, theme, wasmUrl, windowId]);

  const sendPointer = (kind: "pointerdown" | "pointermove" | "pointerup", event: ReactMouseEvent<HTMLCanvasElement>) => {
    const worker = workerRef.current;
    const canvas = canvasRef.current;
    if (!worker || !canvas) return;
    if (kind === "pointerdown") canvas.focus();
    const rect = canvas.getBoundingClientRect();
    const payload = canvasPointerEventSchema.parse({
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "canvas.pointer",
      event: kind,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      width: rect.width,
      height: rect.height
    });
    if (sessionRef.current?.postPortMessage(payload)) {
      setPointerCount((count) => count + 1);
    }
  };

  const sendKey = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (!workerRef.current) return;
    const payload = canvasKeyEventSchema.parse({
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "canvas.key",
      key: event.key,
      code: event.code,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      metaKey: event.metaKey
    });
    if (sessionRef.current?.postPortMessage(payload)) {
      event.preventDefault();
      setKeyCount((count) => count + 1);
    }
  };

  return (
    <div className="worker-app-host">
      <canvas
        ref={canvasRef}
        className="worker-canvas"
        data-testid={`worker-canvas-${manifest.id}`}
        data-render-count={renderCount}
        data-pointer-count={pointerCount}
        data-key-count={keyCount}
        tabIndex={0}
        onMouseDown={(event) => sendPointer("pointerdown", event)}
        onMouseMove={(event) => sendPointer("pointermove", event)}
        onMouseUp={(event) => sendPointer("pointerup", event)}
        onKeyDown={sendKey}
      />
      {status === "Connected" ? null : (
        <div className="app-frame-status" data-testid="worker-app-status">
          {status}
        </div>
      )}
    </div>
  );
}

function withVersionQuery(url: URL, version: string): string {
  if (!url.searchParams.has("v")) {
    url.searchParams.set("v", version);
  }
  return url.toString();
}

function measureCanvas(canvas: HTMLCanvasElement, manifest: AppManifest): CanvasInfo {
  const rect = canvas.getBoundingClientRect();
  return {
    width: rect.width || manifest.window.defaultWidth,
    height: rect.height || manifest.window.defaultHeight,
    dpr: window.devicePixelRatio || 1
  };
}

function renderCommands(canvas: HTMLCanvasElement, commands: CanvasCommand[], dpr: number): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.save();
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const command of commands) {
    if (command.op === "clear") {
      context.fillStyle = command.color;
      context.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    } else if (command.op === "rect") {
      drawRect(context, command);
    } else if (command.op === "line") {
      context.beginPath();
      context.moveTo(command.x1, command.y1);
      context.lineTo(command.x2, command.y2);
      context.strokeStyle = command.stroke;
      context.lineWidth = command.lineWidth ?? 1;
      context.stroke();
    } else if (command.op === "polyline") {
      context.beginPath();
      command.points.forEach((point, index) => {
        if (index === 0) context.moveTo(point.x, point.y);
        else context.lineTo(point.x, point.y);
      });
      context.strokeStyle = command.stroke;
      context.lineWidth = command.lineWidth ?? 1;
      context.stroke();
    } else if (command.op === "text") {
      context.fillStyle = command.color;
      context.font = command.font;
      context.textAlign = command.align ?? "left";
      context.textBaseline = command.baseline ?? "alphabetic";
      if (command.maxWidth) context.fillText(command.text, command.x, command.y, command.maxWidth);
      else context.fillText(command.text, command.x, command.y);
    }
  }
  context.restore();
}

function drawRect(context: CanvasRenderingContext2D, command: Extract<CanvasCommand, { op: "rect" }>): void {
  context.beginPath();
  const radius = Math.min(command.radius ?? 0, command.width / 2, command.height / 2);
  if (radius > 0) {
    context.roundRect(command.x, command.y, command.width, command.height, radius);
  } else {
    context.rect(command.x, command.y, command.width, command.height);
  }
  if (command.fill) {
    context.fillStyle = command.fill;
    context.fill();
  }
  if (command.stroke) {
    context.strokeStyle = command.stroke;
    context.lineWidth = command.lineWidth ?? 1;
    context.stroke();
  }
}
