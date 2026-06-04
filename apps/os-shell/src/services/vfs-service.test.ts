import { BlobConflictError, InMemoryBlobDriver, type BlobDriver, type BlobEntry, type BlobFile, type BlobWriteOptions } from "@winnow/storage";
import { describe, expect, it } from "vitest";
import { VfsService } from "./vfs-service";

describe("VfsService", () => {
  it("creates, lists, stats, and deletes text files through normalized VFS paths", async () => {
    const blobs = new InMemoryBlobDriver();
    const vfs = new VfsService(blobs, { appId: "system", allowCrossApp: true });

    const created = await vfs.writeText("Documents:/hello.txt", "hello");
    expect(created).toMatchObject({ uri: "Documents:/hello.txt", name: "hello.txt", size: 5 });

    await expect(vfs.list("Documents:/")).resolves.toEqual([
      expect.objectContaining({ uri: "Documents:/hello.txt", name: "hello.txt", kind: "file", versionId: created.versionId })
    ]);
    await expect(vfs.stat("Documents:/hello.txt")).resolves.toMatchObject({ uri: "Documents:/hello.txt", size: 5 });

    await vfs.delete("Documents:/hello.txt", created.versionId);
    await expect(vfs.stat("Documents:/hello.txt")).resolves.toBeNull();
  });

  it("rejects traversal before touching blob storage", async () => {
    const vfs = new VfsService(new InMemoryBlobDriver(), { appId: "system", allowCrossApp: true });

    await expect(vfs.list("Documents:/../escape")).rejects.toThrow(/parent/);
  });

  it("renames a file through normalized VFS paths", async () => {
    const blobs = new InMemoryBlobDriver();
    const vfs = new VfsService(blobs, { appId: "system", allowCrossApp: true });
    const created = await vfs.writeText("Desktop:/draft.txt", "draft");

    const renamed = await vfs.renameFile("Desktop:/draft.txt", "final.txt", created.versionId);

    expect(renamed).toMatchObject({ uri: "Desktop:/final.txt", name: "final.txt", size: 5 });
    await expect(vfs.stat("Desktop:/draft.txt")).resolves.toBeNull();
    await expect(vfs.stat("Desktop:/final.txt")).resolves.toMatchObject({ uri: "Desktop:/final.txt", size: 5 });
  });

  it("rejects invalid rename targets before creating a destination", async () => {
    const vfs = new VfsService(new InMemoryBlobDriver(), { appId: "system", allowCrossApp: true });
    const created = await vfs.writeText("Desktop:/draft.txt", "draft");

    await expect(vfs.renameFile("Desktop:/draft.txt", "../escape.txt", created.versionId)).rejects.toThrow(/path separators/);
    await expect(vfs.renameFile("Desktop:/draft.txt", "nested/file.txt", created.versionId)).rejects.toThrow(/path separators/);
    await expect(vfs.list("Desktop:/")).resolves.toEqual([
      expect.objectContaining({ uri: "Desktop:/draft.txt", name: "draft.txt" })
    ]);
  });

  it("rejects rename when the destination already exists", async () => {
    const vfs = new VfsService(new InMemoryBlobDriver(), { appId: "system", allowCrossApp: true });
    const created = await vfs.writeText("Desktop:/draft.txt", "draft");
    await vfs.writeText("Desktop:/final.txt", "existing", { ifAbsent: true });

    await expect(vfs.renameFile("Desktop:/draft.txt", "final.txt", created.versionId)).rejects.toBeInstanceOf(BlobConflictError);
    await expect(vfs.stat("Desktop:/draft.txt")).resolves.toMatchObject({ uri: "Desktop:/draft.txt", size: 5 });
    await expect(vfs.stat("Desktop:/final.txt")).resolves.toMatchObject({ uri: "Desktop:/final.txt", size: 8 });
  });

  it("rejects stale base versions before writing the destination", async () => {
    const vfs = new VfsService(new InMemoryBlobDriver(), { appId: "system", allowCrossApp: true });
    const created = await vfs.writeText("Desktop:/draft.txt", "draft");
    await vfs.writeText("Desktop:/draft.txt", "newer", { baseVersionId: created.versionId });

    await expect(vfs.renameFile("Desktop:/draft.txt", "final.txt", created.versionId)).rejects.toBeInstanceOf(BlobConflictError);
    await expect(vfs.stat("Desktop:/final.txt")).resolves.toBeNull();
  });

  it("rolls back the destination if source delete conflicts", async () => {
    const inner = new InMemoryBlobDriver();
    const blobs = new DeleteConflictBlobDriver(inner, "/winnow/users/default/Desktop/draft.txt");
    const vfs = new VfsService(blobs, { appId: "system", allowCrossApp: true });
    const created = await vfs.writeText("Desktop:/draft.txt", "draft");

    await expect(vfs.renameFile("Desktop:/draft.txt", "final.txt", created.versionId)).rejects.toBeInstanceOf(BlobConflictError);
    await expect(inner.read("/winnow/users/default/Desktop/final.txt")).resolves.toBeNull();
    await expect(vfs.stat("Desktop:/draft.txt")).resolves.toMatchObject({ uri: "Desktop:/draft.txt" });
  });
});

class DeleteConflictBlobDriver implements BlobDriver {
  constructor(
    private readonly inner: BlobDriver,
    private readonly conflictPath: string
  ) {}

  read(path: string): Promise<BlobFile | null> {
    return this.inner.read(path);
  }

  write(path: string, bytes: Uint8Array, options?: BlobWriteOptions): Promise<BlobFile> {
    return this.inner.write(path, bytes, options);
  }

  delete(path: string, baseVersionId?: string): Promise<void> {
    if (path === this.conflictPath) throw new BlobConflictError(path);
    return this.inner.delete(path, baseVersionId);
  }

  list(prefix: string): Promise<BlobEntry[]> {
    return this.inner.list(prefix);
  }
}
