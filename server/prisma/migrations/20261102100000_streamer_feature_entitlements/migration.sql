CREATE TABLE "FeatureOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "streamerId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerOrderId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "amountRupees" INTEGER NOT NULL,
    "durationMonths" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" DATETIME,
    CONSTRAINT "FeatureOrder_streamerId_fkey" FOREIGN KEY ("streamerId") REFERENCES "Streamer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "FeatureOrder_providerOrderId_key" ON "FeatureOrder"("providerOrderId");
CREATE UNIQUE INDEX "FeatureOrder_idempotencyKey_key" ON "FeatureOrder"("idempotencyKey");
CREATE INDEX "FeatureOrder_streamerId_status_idx" ON "FeatureOrder"("streamerId", "status");

CREATE TABLE "StreamerEntitlement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "streamerId" TEXT NOT NULL,
    "featureKey" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StreamerEntitlement_streamerId_fkey" FOREIGN KEY ("streamerId") REFERENCES "Streamer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "StreamerEntitlement_streamerId_featureKey_key" ON "StreamerEntitlement"("streamerId", "featureKey");
CREATE INDEX "StreamerEntitlement_expiresAt_idx" ON "StreamerEntitlement"("expiresAt");
