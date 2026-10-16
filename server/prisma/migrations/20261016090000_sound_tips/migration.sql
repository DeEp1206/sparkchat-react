ALTER TABLE "Stream" ADD COLUMN "soundTips" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Payment" ADD COLUMN "soundTipId" TEXT;
ALTER TABLE "Payment" ADD COLUMN "soundTipName" TEXT;
ALTER TABLE "Payment" ADD COLUMN "soundTipAudioUrl" TEXT;
ALTER TABLE "SuperChat" ADD COLUMN "soundTipName" TEXT;
ALTER TABLE "SuperChat" ADD COLUMN "soundTipAudioUrl" TEXT;
