import type { BlobDriver, BlobEntry, BlobFile, BlobWriteOptions } from "./interfaces";
import { IndexedDbBlobDriver } from "./indexed-db-blob";
import { BlobConflictError } from "./memory";

type MinimalStorageManager = StorageManager & {
  getDirectory?: () => Promise<any>;
};

export class OpfsBlobDriver implements BlobDriver {
  private readonly fallback = new IndexedDbBlobDriver();

  async read(path: string): Promise<BlobFile | null> {
    const root = await this.root();
    if (!root) return this.fallback.read(path);
    try {
      const handle = await this.fileHandle(root, path, false);
      if (!handle) return null;
      const file = await handle.getFile();
      return {
        path,
        bytes: new Uint8Array(await file.arrayBuffer()),
        size: file.size,
        updatedAt: new Date(file.lastModified).toISOString(),
        versionId: `${file.lastModified}-${file.size}`
      };
    } catch {
      return null;
    }
  }

  async write(path: string, bytes: Uint8Array, options: BlobWriteOptions = {}): Promise<BlobFile> {
    const existing = await this.read(path);
    if (options.ifAbsent && existing) throw new BlobConflictError(path);
    if (options.baseVersionId && existing && existing.versionId !== options.baseVersionId) {
      throw new BlobConflictError(path);
    }

    const root = await this.root();
    if (!root) return this.fallback.write(path, bytes, options);
    const handle = await this.fileHandle(root, path, true);
    const writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
    const written = await this.read(path);
    if (!written) throw new Error(`OPFS write failed for ${path}.`);
    return written;
  }

  async delete(path: string, baseVersionId?: string): Promise<void> {
    const existing = await this.read(path);
    if (baseVersionId && existing && existing.versionId !== baseVersionId) {
      throw new BlobConflictError(path);
    }
    const root = await this.root();
    if (!root) return this.fallback.delete(path, baseVersionId);
    const segments = cleanSegments(path);
    const fileName = segments.pop();
    if (!fileName) return;
    const dir = await this.directory(root, segments, false);
    if (dir) await dir.removeEntry(fileName).catch(() => undefined);
  }

  async list(prefix: string): Promise<BlobEntry[]> {
    const root = await this.root();
    if (!root) return this.fallback.list(prefix);
    const files: BlobEntry[] = [];
    await this.walk(root, "", files, prefix);
    return files;
  }

  private async root(): Promise<any | null> {
    const manager = typeof navigator !== "undefined" ? (navigator.storage as MinimalStorageManager) : undefined;
    return manager?.getDirectory ? manager.getDirectory() : null;
  }

  private async fileHandle(root: any, path: string, create: boolean): Promise<any | null> {
    const segments = cleanSegments(path);
    const fileName = segments.pop();
    if (!fileName) return null;
    const dir = await this.directory(root, segments, create);
    return dir ? dir.getFileHandle(fileName, { create }) : null;
  }

  private async directory(root: any, segments: string[], create: boolean): Promise<any | null> {
    let dir = root;
    for (const segment of segments) {
      try {
        dir = await dir.getDirectoryHandle(segment, { create });
      } catch {
        return null;
      }
    }
    return dir;
  }

  private async walk(dir: any, currentPath: string, files: BlobEntry[], prefix: string): Promise<void> {
    for await (const [name, handle] of dir.entries()) {
      const nextPath = `${currentPath}/${name}`;
      if (handle.kind === "directory") {
        await this.walk(handle, nextPath, files, prefix);
      } else if (nextPath.startsWith(prefix)) {
        const file = await handle.getFile();
        files.push({
          path: nextPath,
          size: file.size,
          updatedAt: new Date(file.lastModified).toISOString(),
          versionId: `${file.lastModified}-${file.size}`
        });
      }
    }
  }
}

function cleanSegments(path: string): string[] {
  return path.split("/").filter(Boolean);
}
