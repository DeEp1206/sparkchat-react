ALTER TABLE "Streamer" ADD COLUMN "uniqueName" TEXT NOT NULL DEFAULT '';

UPDATE "Streamer"
SET "uniqueName" = CASE lower("displayName")
  WHEN 'deep' THEN 'Deep12'
  WHEN 'jeet' THEN 'Jeet12'
  ELSE 's_' || substr("id", 1, 10)
END
WHERE "uniqueName" = '';

CREATE UNIQUE INDEX "Streamer_uniqueName_key" ON "Streamer"("uniqueName");