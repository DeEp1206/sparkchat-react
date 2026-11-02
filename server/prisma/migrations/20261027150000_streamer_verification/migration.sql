ALTER TABLE "Streamer" ADD COLUMN "verificationStatus" TEXT NOT NULL DEFAULT 'NOT_REQUESTED';
ALTER TABLE "Streamer" ADD COLUMN "verificationCode" TEXT;
