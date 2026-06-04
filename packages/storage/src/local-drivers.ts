import type { BlobDriver, MetadataDriver } from "./interfaces";
import { IndexedDbMetadataDriver } from "./indexed-db-metadata";
import { OpfsBlobDriver } from "./opfs-blob";

export interface LocalDrivers {
  metadata: MetadataDriver;
  blobs: BlobDriver;
}

export function createLocalDrivers(): LocalDrivers {
  return {
    metadata: new IndexedDbMetadataDriver(),
    blobs: new OpfsBlobDriver()
  };
}
