import { describe, expect, it, vi } from "vitest";
import { HereNowMetadataDriver, MetadataSizeError } from "./here-now-metadata";

describe("HereNowMetadataDriver", () => {
  it("creates, reads, updates, lists, and deletes logical records through Site Data", async () => {
    const records = new Map<string, { id: string; data: Record<string, unknown>; updatedAt: string }>();
    let next = 1;
    const fetchSiteData = vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "https://winnow.test");
      const collection = url.pathname.split("/").at(3) ?? "";
      const recordId = url.pathname.split("/").at(4);
      if (init?.method === "POST") {
        const data = JSON.parse(String(init.body));
        const id = `rec_${String(next++).padStart(26, "0")}`;
        records.set(`${collection}:${id}`, { id, data: { ...data, collection }, updatedAt: "2026-06-01T00:00:00.000Z" });
        return json({ record: records.get(`${collection}:${id}`) });
      }
      if (init?.method === "PATCH" && recordId) {
        const key = `${collection}:${recordId}`;
        const existing = records.get(key);
        if (!existing) return json({ error: "not found" }, 404);
        existing.data = { ...existing.data, ...JSON.parse(String(init.body)) };
        existing.updatedAt = "2026-06-01T00:01:00.000Z";
        return json({ record: existing });
      }
      if (init?.method === "DELETE" && recordId) {
        records.delete(`${collection}:${recordId}`);
        return json({ deleted: true });
      }
      if (recordId) {
        return json({ record: records.get(`${collection}:${recordId}`) });
      }
      return json({ records: [...records.values()].filter((record) => record.data.collection === collection), nextCursor: null });
    });
    const driver = new HereNowMetadataDriver({ fetch: fetchSiteData as unknown as typeof fetch, baseUrl: "/.herenow/data" });

    const created = await driver.set("settings", "theme", { mode: "dark" });
    expect(created).toMatchObject({ collection: "settings", id: "theme", value: { mode: "dark" }, version: 1 });
    expect(fetchSiteData).toHaveBeenCalledWith(
      "/.herenow/data/settings",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "content-type": "application/json", "idempotency-key": "settings:theme" })
      })
    );

    await expect(driver.get("settings", "theme")).resolves.toMatchObject({ value: { mode: "dark" }, version: 1 });
    await expect(driver.set("settings", "theme", { mode: "light" })).resolves.toMatchObject({
      value: { mode: "light" },
      version: 2
    });
    await expect(driver.list("settings", "th")).resolves.toHaveLength(1);
    await driver.delete("settings", "theme");
    await expect(driver.get("settings", "theme")).resolves.toBeNull();
  });

  it("looks up generated record ids by record_key when the cache is cold", async () => {
    const fetchSiteData = vi.fn(async (input: string) => {
      const url = new URL(input, "https://winnow.test");
      if (url.pathname.endsWith("/settings")) {
        return json({
          records: [
            {
              id: "rec_00000000000000000000000001",
              data: { collection: "settings", record_key: "theme", value_json: "{\"mode\":\"dark\"}", version: 3 },
              updatedAt: "2026-06-01T00:00:00.000Z"
            }
          ],
          nextCursor: null
        });
      }
      return json({ error: "not found" }, 404);
    });
    const driver = new HereNowMetadataDriver({ fetch: fetchSiteData as unknown as typeof fetch });

    await expect(driver.get("settings", "theme")).resolves.toMatchObject({ value: { mode: "dark" }, version: 3 });
  });

  it("fails closed on oversized metadata records", async () => {
    const driver = new HereNowMetadataDriver({ fetch: vi.fn(), maxRecordBytes: 64 });

    await expect(driver.set("settings", "large", { text: "x".repeat(200) })).rejects.toBeInstanceOf(MetadataSizeError);
  });

  it("surfaces forbidden Site Data access", async () => {
    const driver = new HereNowMetadataDriver({ fetch: vi.fn(async () => json({ code: "forbidden" }, 403)) });

    await expect(driver.list("settings")).rejects.toThrow(/Site Data request failed with HTTP 403/);
  });
});

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" }
  });
}
