import { describe, expect, it } from "vitest";
import { NotificationStore } from "./notifications";

describe("notification store", () => {
  it("notifies subscribers when notifications are created and cleared", () => {
    const store = new NotificationStore();
    const snapshots: number[] = [];
    const unsubscribe = store.subscribe(() => snapshots.push(store.list().length));

    const id = store.create({ title: "<b>Saved</b>", body: "Literal text only" });
    expect(store.list()[0]).toMatchObject({ id, title: "<b>Saved</b>", unread: true });

    store.markAllRead();
    expect(store.unreadCount()).toBe(0);

    store.clear();
    expect(store.list()).toEqual([]);
    expect(snapshots).toEqual([1, 1, 0]);

    unsubscribe();
  });
});
