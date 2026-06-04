import { describe, expect, it, vi } from "vitest";
import { BlobConflictError } from "./memory";
import { HereNowBlobDriver } from "./here-now-blob";

describe("HereNowBlobDriver", () => {
  it("lists Drive entries without downloading file bytes", async () => {
    const fetchDrive = vi.fn(async (input: string) => {
      const url = new URL(input, "https://winnow.test");
      expect(url.pathname).toBe("/api/hn/drives/drv_test/files");
      expect(url.searchParams.get("prefix")).toBe("winnow/users/default/Documents");
      return json({
        files: [
          {
            path: "winnow/users/default/Documents/hello.txt",
            etag: "etag-1",
            size: 5,
            versionId: "dv1",
            updatedAt: "2026-06-01T00:00:00.000Z"
          }
        ],
        nextCursor: null
      });
    });
    const driver = new HereNowBlobDriver({ driveId: "drv_test", fetch: fetchDrive as unknown as typeof fetch });

    await expect(driver.list("/winnow/users/default/Documents")).resolves.toEqual([
      {
        path: "/winnow/users/default/Documents/hello.txt",
        size: 5,
        updatedAt: "2026-06-01T00:00:00.000Z",
        versionId: "etag-1"
      }
    ]);
  });

  it("writes through staged upload and finalize with baseVersionId concurrency", async () => {
    const fetchDrive = vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "https://winnow.test");
      if (url.pathname.endsWith("/uploads")) {
        expect(JSON.parse(String(init?.body))).toMatchObject({
          path: "winnow/users/default/Documents/hello.txt",
          size: 5
        });
        return json({
          uploadId: "upload-1",
          uploadUrl: "https://test-bucket.r2.cloudflarestorage.com/herenow/drives/upload-1?sig=abc",
          finalizeUrl: "https://here.now/api/v1/drives/drv_test/files/finalize",
          headers: {},
          expiresInSeconds: 60
        });
      }
      if (input === "/api/hn-upload/herenow/drives/upload-1?sig=abc") {
        expect(init?.method).toBe("PUT");
        expect(await new Response(init?.body).text()).toBe("hello");
        return new Response(null, { status: 200 });
      }
      if (url.pathname === "/api/hn/drives/drv_test/files" && init?.method === "PATCH") {
        expect(JSON.parse(String(init?.body))).toMatchObject({
          ops: [{ op: "write", path: "winnow/users/default/Documents/hello.txt", uploadId: "upload-1", ifMatch: "etag-1" }]
        });
        return json({
          success: true,
          files: [
            {
              path: "winnow/users/default/Documents/hello.txt",
              etag: "etag-2",
              versionId: "dv2",
              size: 5,
              updatedAt: "2026-06-01T00:00:01.000Z"
            }
          ]
        });
      }
      throw new Error(`unexpected fetch ${input}`);
    });
    const driver = new HereNowBlobDriver({ driveId: "drv_test", fetch: fetchDrive as unknown as typeof fetch });

    await expect(driver.write("/winnow/users/default/Documents/hello.txt", new TextEncoder().encode("hello"), { baseVersionId: "etag-1" }))
      .resolves.toMatchObject({ path: "/winnow/users/default/Documents/hello.txt", versionId: "etag-2" });
    expect(fetchDrive).not.toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ authorization: expect.any(String) }) }));
  });

  it("maps Drive conflict responses to BlobConflictError", async () => {
    const driver = new HereNowBlobDriver({
      driveId: "drv_test",
      fetch: vi.fn(async () => json({ code: "conflict" }, 409)) as unknown as typeof fetch
    });

    await expect(driver.write("/winnow/users/default/Documents/hello.txt", new Uint8Array(), { baseVersionId: "old" }))
      .rejects.toBeInstanceOf(BlobConflictError);
  });

  it("reads bytes and then serves the cached version without a second network call", async () => {
    const fetchDrive = vi.fn(async () => new Response("hello", {
      headers: {
        etag: "\"etag-1\"",
        "content-length": "5",
        "last-modified": "Mon, 01 Jun 2026 00:00:00 GMT",
        "x-drive-version": "dv1"
      }
    }));
    const driver = new HereNowBlobDriver({ driveId: "drv_test", fetch: fetchDrive as unknown as typeof fetch });

    await expect(driver.read("/winnow/users/default/Documents/hello.txt")).resolves.toMatchObject({ versionId: "etag-1" });
    await expect(driver.read("/winnow/users/default/Documents/hello.txt")).resolves.toMatchObject({ versionId: "etag-1" });
    expect(fetchDrive).toHaveBeenCalledTimes(1);
  });

  it("deletes through a batch operation with per-file ETag", async () => {
    const fetchDrive = vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "https://winnow.test");
      expect(url.pathname).toBe("/api/hn/drives/drv_test/files");
      expect(init?.method).toBe("PATCH");
      expect(JSON.parse(String(init?.body))).toEqual({
        ops: [{ op: "delete", path: "winnow/users/default/Documents/hello.txt", ifMatch: "etag-1" }]
      });
      return json({ deleted: true });
    });
    const driver = new HereNowBlobDriver({ driveId: "drv_test", fetch: fetchDrive as unknown as typeof fetch });

    await expect(driver.delete("/winnow/users/default/Documents/hello.txt", "etag-1")).resolves.toBeUndefined();
    expect(fetchDrive).not.toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ authorization: expect.any(String) }) }));
  });

  it("rejects unversioned Drive deletes before making a request", async () => {
    const fetchDrive = vi.fn();
    const driver = new HereNowBlobDriver({ driveId: "drv_test", fetch: fetchDrive as unknown as typeof fetch });

    await expect(driver.delete("/winnow/users/default/Documents/hello.txt")).rejects.toBeInstanceOf(BlobConflictError);
    expect(fetchDrive).not.toHaveBeenCalled();
  });
});

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" }
  });
}
