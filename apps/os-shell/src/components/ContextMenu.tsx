import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CommandIcon, type CommandIconName } from "./icons";

export type ContextMenuItem =
  | {
      type: "item";
      id: string;
      label: string;
      icon?: CommandIconName;
      danger?: boolean;
      disabled?: boolean;
      onSelect(): void;
    }
  | {
      type: "separator";
      id: string;
    };

export interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose(): void;
  testId?: string;
}

export function ContextMenu({ x, y, items, onClose, testId = "context-menu" }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemIndexes = useMemo(
    () => items.map((item, index) => (item.type === "item" && !item.disabled ? index : -1)).filter((index) => index >= 0),
    [items]
  );
  const [activeIndex, setActiveIndex] = useState(itemIndexes[0] ?? -1);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    const margin = 8;
    setPosition({
      left: Math.max(margin, Math.min(x, window.innerWidth - rect.width - margin)),
      top: Math.max(margin, Math.min(y, window.innerHeight - rect.height - margin))
    });
  }, [items, x, y]);

  useEffect(() => {
    setActiveIndex(itemIndexes[0] ?? -1);
  }, [itemIndexes]);

  useEffect(() => {
    menuRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onResize = () => onClose();
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [onClose]);

  const selectItem = (item: ContextMenuItem) => {
    if (item.type !== "item" || item.disabled) return;
    item.onSelect();
    onClose();
  };

  const moveActive = (direction: 1 | -1) => {
    if (!itemIndexes.length) return;
    const currentPosition = Math.max(0, itemIndexes.indexOf(activeIndex));
    const nextPosition = (currentPosition + direction + itemIndexes.length) % itemIndexes.length;
    setActiveIndex(itemIndexes[nextPosition]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveActive(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveActive(-1);
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(itemIndexes[0] ?? -1);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(itemIndexes.at(-1) ?? -1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (activeIndex >= 0) selectItem(items[activeIndex]);
        break;
      case "Escape":
        event.preventDefault();
        onClose();
        break;
    }
  };

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: position.left, top: position.top }}
      role="menu"
      tabIndex={-1}
      data-testid={testId}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item, index) =>
        item.type === "separator" ? (
          <div key={item.id} className="context-menu-separator" role="separator" />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            className={`context-menu-item ${item.danger ? "is-danger" : ""} ${index === activeIndex ? "is-active" : ""}`}
            disabled={item.disabled}
            onMouseEnter={() => {
              if (!item.disabled) setActiveIndex(index);
            }}
            onClick={() => selectItem(item)}
            data-testid={`context-menu-${item.id}`}
          >
            {item.icon ? <CommandIcon name={item.icon} /> : <span className="context-menu-icon-placeholder" aria-hidden="true" />}
            <span>{item.label}</span>
          </button>
        )
      )}
    </div>
  );
}
