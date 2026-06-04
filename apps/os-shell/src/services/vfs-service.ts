import { normalizeVfsUri, type NormalizedVfsUri } from "@winnow/security";
import { BlobConflictError, type BlobDriver, type BlobEntry, type BlobWriteOptions } from "@winnow/storage";

export interface VfsServiceOptions {
  appId: string;
  allowCrossApp?: boolean;
}

export interface VfsEntry {
  uri: string;
  name: string;
  kind: "file";
  size: number;
  updatedAt: string;
  versionId: string;
}

export class VfsService {
  constructor(
    private readonly blobs: BlobDriver,
    private readonly options: VfsServiceOptions
  ) {}

  async list(uri: string): Promise<VfsEntry[]> {
    const normalized = this.normalize(uri);
    const entries = await this.blobs.list(normalized.drivePath);
    return entries
      .filter((entry) => entry.path !== normalized.drivePath)
      .map((entry) => this.toVfsEntry(normalized, entry))
      .filter((entry): entry is VfsEntry => Boolean(entry));
  }

  async stat(uri: string): Promise<VfsEntry | null> {
    const normalized = this.normalize(uri);
    const entries = await this.blobs.list(normalized.drivePath);
    const entry = entries.find((candidate) => candidate.path === normalized.drivePath);
    return entry ? this.toVfsEntry(parentOf(normalized), entry) : null;
  }

  async writeText(uri: string, content: string, options?: BlobWriteOptions): Promise<VfsEntry> {
    const normalized = this.normalize(uri);
    const file = await this.blobs.write(normalized.drivePath, new TextEncoder().encode(content), options);
    const entry = this.toVfsEntry(parentOf(normalized), file);
    if (!entry) throw new Error(`Could not map written file to VFS entry: ${uri}`);
    return entry;
  }

  async delete(uri: string, baseVersionId?: string): Promise<void> {
    const normalized = this.normalize(uri);
    await this.blobs.delete(normalized.drivePath, baseVersionId);
  }

  async renameFile(uri: string, newName: string, baseVersionId?: string): Promise<VfsEntry> {
    const cleanName = newName.trim();
    const validationError = validateFileName(cleanName);
    if (validationError) throw new Error(validationError);

    const source = this.normalize(uri);
    const parent = parentOf(source);
    const destination = this.normalize(joinNormalizedParent(parent, cleanName));
    if (source.drivePath === destination.drivePath) {
      const existing = await this.stat(uri);
      if (!existing) throw new Error(`File not found: ${uri}`);
      return existing;
    }

    const sourceFile = await this.blobs.read(source.drivePath);
    if (!sourceFile) throw new Error(`File not found: ${uri}`);
    if (baseVersionId && sourceFile.versionId !== baseVersionId) {
      throw new BlobConflictError(source.drivePath);
    }

    const destinationFile = await this.blobs.write(destination.drivePath, sourceFile.bytes, { ifAbsent: true, createParents: true });
    try {
      await this.blobs.delete(source.drivePath, sourceFile.versionId);
    } catch (error) {
      await this.blobs.delete(destination.drivePath, destinationFile.versionId).catch(() => undefined);
      throw error;
    }

    const entry = this.toVfsEntry(parent, destinationFile);
    if (!entry) throw new Error(`Could not map renamed file to VFS entry: ${newName}`);
    return entry;
  }

  normalize(uri: string): NormalizedVfsUri {
    return normalizeVfsUri(uri, this.options);
  }

  private toVfsEntry(root: NormalizedVfsUri, entry: BlobEntry): VfsEntry | null {
    const prefix = root.drivePath.endsWith("/") ? root.drivePath : `${root.drivePath}/`;
    const rest = entry.path === root.drivePath ? entry.path.split("/").at(-1) ?? "" : entry.path.slice(prefix.length);
    if (!rest || rest.includes("/")) return null;
    const uriPrefix = root.relPath ? `${root.scheme}:/${root.relPath}` : `${root.scheme}:`;
    return {
      uri: `${uriPrefix}/${rest}`,
      name: rest,
      kind: "file",
      size: entry.size,
      updatedAt: entry.updatedAt,
      versionId: entry.versionId
    };
  }
}

function validateFileName(fileName: string): string | null {
  if (!fileName) return "Enter a file name.";
  if (/[\\/]/.test(fileName)) return "File names cannot include path separators.";
  if (/[\x00-\x1F]/.test(fileName)) return "File names cannot include control characters.";
  return null;
}

function joinNormalizedParent(parent: NormalizedVfsUri, fileName: string): string {
  const prefix = parent.relPath ? `${parent.scheme}:/${parent.relPath}` : `${parent.scheme}:`;
  return `${prefix}/${fileName}`;
}

function parentOf(path: NormalizedVfsUri): NormalizedVfsUri {
  const parts = path.relPath.split("/").filter(Boolean);
  parts.pop();
  const relPath = parts.join("/");
  const drivePath = relPath ? path.drivePath.slice(0, -1 * (path.relPath.length - relPath.length)) : path.drivePath.slice(0, -1 * path.relPath.length).replace(/\/$/, "");
  return {
    scheme: path.scheme,
    relPath,
    drivePath
  };
}
