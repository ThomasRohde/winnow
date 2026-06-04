import { InMemoryMetadataDriver } from "@winnow/storage";
import { describe, expect, it } from "vitest";
import { TrustService } from "./trust-service";

describe("trust service", () => {
  it("persists trusted origins and revocations in metadata", async () => {
    const metadata = new InMemoryMetadataDriver();
    const service = new TrustService(metadata);

    await service.trustOrigin("https://apps.example.test");
    await service.revokeAppId("com.example.bad");
    await service.revokePackageHash("sha256-bad");

    await expect(new TrustService(metadata).loadPolicy()).resolves.toEqual({
      trustedOrigins: ["https://apps.example.test"],
      revokedAppIds: ["com.example.bad"],
      revokedPackageHashes: ["sha256-bad"]
    });
  });
});
