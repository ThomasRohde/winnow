import { UNTRUSTED_IFRAME_SANDBOX } from "@winnow/security";
import { useEffect, useRef, useState } from "react";
import type { AppManifest } from "@winnow/app-manifest";
import type { LaunchContext, ThemeTokens } from "@winnow/os-api";
import type { RpcDispatcher } from "../services/rpc-dispatcher";
import type { WindowLifecycle } from "../state/window-manager";
import { IframeBridgeSession } from "./bridge-session";

export interface AppFrameProps {
  manifest: AppManifest;
  entryUrl?: string;
  windowId: string;
  theme: ThemeTokens;
  launchContext?: LaunchContext;
  dispatcher: RpcDispatcher;
  onLifecycleChange(lifecycle: WindowLifecycle, statusMessage?: string): void;
}

export function AppFrame({ manifest, entryUrl, windowId, theme, launchContext, dispatcher, onLifecycleChange }: AppFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const sessionRef = useRef<IframeBridgeSession | null>(null);
  const lifecycleRef = useRef(onLifecycleChange);
  const [status, setStatus] = useState("Launching");

  useEffect(() => {
    lifecycleRef.current = onLifecycleChange;
  }, [onLifecycleChange]);

  useEffect(() => {
    const iframe = iframeRef.current;
    const iframeWindow = iframe?.contentWindow;
    if (!iframeWindow) return undefined;
    lifecycleRef.current("handshaking", "Waiting for app.ready");

    const session = new IframeBridgeSession({
      iframeWindow,
      manifest,
      windowId,
      theme,
      locale: navigator.language,
      launchContext: launchContext ?? { reason: "user-launch" },
      dispatcher,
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

    const onMessage = (event: MessageEvent) => {
      session.handleWindowMessage(event);
    };
    window.addEventListener("message", onMessage);
    iframe.src = entryUrl ?? manifest.entry.url;
    return () => {
      window.removeEventListener("message", onMessage);
      session.close();
      sessionRef.current = null;
      iframe.removeAttribute("src");
    };
  }, [dispatcher, entryUrl, launchContext, manifest, theme, windowId]);

  return (
    <div className="app-frame">
      <iframe
        ref={iframeRef}
        title={manifest.name}
        sandbox={UNTRUSTED_IFRAME_SANDBOX}
        data-testid={`iframe-${manifest.id}`}
      />
      {status === "Connected" ? null : (
        <div className="app-frame-status" data-testid="app-frame-status">
          {status}
        </div>
      )}
    </div>
  );
}
