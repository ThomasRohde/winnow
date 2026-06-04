import { API_VERSION } from "@winnow/os-api";
import { connectToOS, createCanvasHost, type CanvasHost } from "@winnow/app-sdk-wasm";

declare const Go: new () => {
  importObject: WebAssembly.Imports;
  run(instance: WebAssembly.Instance): Promise<void>;
};

type CalculatorInit = (payload: string) => void;
type CalculatorEvent = (payload: string) => void;

const appId = "com.winnow.calculator";
let canvas: CanvasHost | null = null;

void main().catch((error) => {
  renderError(error instanceof Error ? error.message : "Calculator failed");
});

async function main() {
  const os = await connectToOS({ appId, manifestVersion: 1, requestedApiVersion: API_VERSION });
  canvas = createCanvasHost();
  await os.window.setTitle("Calculator");

  globalThis.__winnowCalculatorRender = (payload: string) => {
    try {
      canvas?.render(JSON.parse(payload));
    } catch {
      renderError("Calculator render payload failed validation.");
    }
  };
  globalThis.__winnowCalculatorSetTitle = (title: string) => {
    void os.window.setTitle(title);
  };

  const go = new Go();
  const bytes = await fetchWasm(os.worker.wasmUrl);
  const result = (await WebAssembly.instantiate(bytes, go.importObject)) as
    | WebAssembly.Instance
    | WebAssembly.WebAssemblyInstantiatedSource;
  const instance = "instance" in result ? result.instance : result;
  void go.run(instance);

  const calculatorInit = await waitForCalculatorInit();
  calculatorInit(
    JSON.stringify({
      theme: os.init.theme,
      canvas: os.worker.canvas,
      locale: os.init.locale
    })
  );

  canvas.onPointer((event) => {
    const handler = globalThis.__winnowCalculatorPointer;
    if (handler) handler(JSON.stringify(event));
  });
  canvas.onKey((event) => {
    const handler = globalThis.__winnowCalculatorKey;
    if (handler) handler(JSON.stringify(event));
  });
}

async function fetchWasm(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Calculator WASM fetch failed with HTTP ${response.status}.`);
  return new Uint8Array(await response.arrayBuffer());
}

function waitForCalculatorInit(): Promise<CalculatorInit> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (typeof globalThis.__winnowCalculatorInit === "function") {
        clearInterval(timer);
        resolve(globalThis.__winnowCalculatorInit);
        return;
      }
      if (Date.now() - started > 5_000) {
        clearInterval(timer);
        reject(new Error("Calculator Go runtime did not initialize."));
      }
    }, 10);
  });
}

function renderError(message: string): void {
  canvas?.render([
    { op: "clear", color: "#ffffff" },
    {
      op: "text",
      text: message,
      x: 20,
      y: 40,
      color: "#b91c1c",
      font: "600 14px Arial, Helvetica, sans-serif",
      align: "left",
      baseline: "middle",
      maxWidth: 300
    }
  ]);
}

declare global {
  // Set by Go after wasm_exec.js has started the Go runtime.
  var __winnowCalculatorInit: CalculatorInit | undefined;
  var __winnowCalculatorPointer: CalculatorEvent | undefined;
  var __winnowCalculatorKey: CalculatorEvent | undefined;
  // Set by this adapter and called from Go.
  var __winnowCalculatorRender: ((payload: string) => void) | undefined;
  var __winnowCalculatorSetTitle: ((title: string) => void) | undefined;
}
