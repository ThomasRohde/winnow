import { useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { canResizeWindow, type Rect, type SnapPosition, type WindowState } from "../state/window-manager";
import { CommandIcon } from "./icons";

export interface WindowFrameProps {
  window: WindowState;
  children: ReactNode;
  onClose(): void;
  onMove(x: number, y: number): void;
  onResize(width: number, height: number): void;
  onMaximize(rect: Rect): void;
  onSnap(snap: SnapPosition, rect: Rect): void;
  onRestore(): void;
  onFocus(): void;
  onOpenContextMenu(x: number, y: number): void;
}

export function WindowFrame({
  window,
  children,
  onClose,
  onMove,
  onResize,
  onMaximize,
  onSnap,
  onRestore,
  onFocus,
  onOpenContextMenu
}: WindowFrameProps) {
  const resizeStart = useRef<{ pointerId: number; x: number; y: number; width: number; height: number } | null>(null);
  const dragStart = useRef<{ pointerId: number; x: number; y: number; originX: number; originY: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const canResize = canResizeWindow(window);
  const isMaximized = canResize && Boolean(window.restoreRect && !window.snap);
  const isSnapped = canResize && Boolean(window.snap);
  const style = {
    // Position via the `translate` longhand so the open animation (opacity)
    // never has to fight a `transform` set here.
    translate: `${window.rect.x}px ${window.rect.y}px`,
    width: `${window.rect.width}px`,
    height: `${window.rect.height}px`,
    zIndex: window.zIndex
  };

  const beginDrag = (event: ReactPointerEvent<HTMLElement>) => {
    // Don't start a drag from the window controls — let their clicks through.
    if ((event.target as HTMLElement).closest(".window-actions")) return;
    if (event.button !== 0) return;
    if (isMaximized) return;
    event.preventDefault();
    onFocus();
    dragStart.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      originX: window.rect.x,
      originY: window.rect.y
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const drag = (event: ReactPointerEvent<HTMLElement>) => {
    const start = dragStart.current;
    if (!start) return;
    event.preventDefault();
    // Clamp so a window can never be dragged fully off-screen.
    const maxX = Math.max(0, globalThis.innerWidth - 80);
    const maxY = Math.max(0, globalThis.innerHeight - 80);
    const nextX = Math.min(Math.max(start.originX + (event.clientX - start.x), 0), maxX);
    const nextY = Math.min(Math.max(start.originY + (event.clientY - start.y), 0), maxY);
    onMove(nextX, nextY);
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!dragStart.current) return;
    if (event.currentTarget.hasPointerCapture(dragStart.current.pointerId)) {
      event.currentTarget.releasePointerCapture(dragStart.current.pointerId);
    }
    dragStart.current = null;
    setDragging(false);
  };

  const beginResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!canResize || isMaximized) return;
    event.preventDefault();
    event.stopPropagation();
    onFocus();
    resizeStart.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: window.rect.width,
      height: window.rect.height
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const resize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!resizeStart.current) return;
    event.preventDefault();
    const nextWidth = resizeStart.current.width + event.clientX - resizeStart.current.x;
    const nextHeight = resizeStart.current.height + event.clientY - resizeStart.current.y;
    onResize(nextWidth, nextHeight);
  };

  const endResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!resizeStart.current) return;
    if (event.currentTarget.hasPointerCapture(resizeStart.current.pointerId)) {
      event.currentTarget.releasePointerCapture(resizeStart.current.pointerId);
    }
    resizeStart.current = null;
  };

  const toggleMaximize = () => {
    if (!canResize) return;
    onFocus();
    if (isMaximized) {
      onRestore();
      return;
    }
    const margin = 8;
    const taskbarHeight = 72;
    onMaximize({
      x: margin,
      y: margin,
      width: Math.max(360, globalThis.innerWidth - margin * 2),
      height: Math.max(240, globalThis.innerHeight - taskbarHeight - margin * 2)
    });
  };

  const snapWindow = (snap: Extract<SnapPosition, "left" | "right">) => {
    if (!canResize) return;
    onFocus();
    const margin = 8;
    const taskbarHeight = 72;
    const availableWidth = Math.max(720, globalThis.innerWidth - margin * 2);
    const availableHeight = Math.max(240, globalThis.innerHeight - taskbarHeight - margin * 2);
    const width = Math.max(320, Math.floor((availableWidth - margin) / 2));
    onSnap(snap, {
      x: snap === "left" ? margin : Math.max(margin, globalThis.innerWidth - margin - width),
      y: margin,
      width,
      height: availableHeight
    });
  };

  const openContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onFocus();
    onOpenContextMenu(event.clientX, event.clientY);
  };

  return (
    <section
      className={`window ${window.focused ? "is-focused" : ""} ${dragging ? "is-dragging" : ""} ${isMaximized ? "is-maximized" : ""} ${isSnapped ? "is-snapped" : ""}`}
      style={style}
      data-testid={`window-${window.appId}`}
      onMouseDown={onFocus}
    >
      <header
        className="window-titlebar"
        data-testid={`titlebar-${window.appId}`}
        onPointerDown={beginDrag}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onContextMenu={openContextMenu}
      >
        <span className="window-dot" aria-hidden="true" />
        <span className="window-title" data-testid={`title-${window.appId}`}>
          {window.title}
        </span>
        <div className="window-actions">
          {canResize ? (
            <>
              <button
                type="button"
                className="win-ctl"
                aria-label="Snap left"
                title="Snap left"
                onClick={() => snapWindow("left")}
                data-testid={`snap-left-${window.appId}`}
              >
                <CommandIcon name="snapLeft" />
              </button>
              <button
                type="button"
                className="win-ctl"
                aria-label="Snap right"
                title="Snap right"
                onClick={() => snapWindow("right")}
                data-testid={`snap-right-${window.appId}`}
              >
                <CommandIcon name="snapRight" />
              </button>
              <button
                type="button"
                className="win-ctl"
                aria-label={isMaximized ? "Restore window" : "Maximize window"}
                title={isMaximized ? "Restore" : "Maximize"}
                onClick={toggleMaximize}
              >
                <CommandIcon name={isMaximized ? "restore" : "maximize"} />
              </button>
            </>
          ) : null}
          <button type="button" className="win-ctl is-close" aria-label="Close window" title="Close" onClick={onClose}>
            <CommandIcon name="close" />
          </button>
        </div>
      </header>
      <div className="window-body">{children}</div>
      {canResize ? (
        <button
          type="button"
          className="window-resize-handle"
          aria-label="Resize window"
          title="Resize"
          data-testid={`resize-${window.appId}`}
          onPointerDown={beginResize}
          onPointerMove={resize}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          onContextMenu={openContextMenu}
        >
          <CommandIcon name="resize" />
        </button>
      ) : null}
    </section>
  );
}
