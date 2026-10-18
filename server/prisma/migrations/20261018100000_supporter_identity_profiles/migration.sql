CREATE TABLE "Supporter" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "uniqueId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "Supporter_uniqueId_key" ON "Supporter"("uniqueId");
CREATE UNIQUE INDEX "Supporter_email_key" ON "Supporter"("email");

ALTER TABLE "Streamer" ADD COLUMN "instagramHandle" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Streamer" ADD COLUMN "youtubeUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Streamer" ADD COLUMN "discordUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Streamer" ADD COLUMN "superStickers" TEXT NOT NULL DEFAULT '[]';
UPDATE "Streamer" SET "superStickers" = '[{"id":"thumbs-up","name":"Thumbs up","emoji":"👍","priceRupees":10,"animated":false},{"id":"heart","name":"Heart","emoji":"❤️","priceRupees":12,"animated":false},{"id":"laugh","name":"Laughing","emoji":"😂","priceRupees":10,"animated":false},{"id":"fire","name":"Fire","emoji":"🔥","priceRupees":12,"animated":false},{"id":"star","name":"Star","emoji":"⭐","priceRupees":10,"animated":false},{"id":"clap","name":"Clapping","emoji":"👏","priceRupees":10,"animated":false},{"id":"hundred","name":"One hundred","emoji":"💯","priceRupees":12,"animated":false},{"id":"pray","name":"Thank you","emoji":"🙏","priceRupees":15,"animated":false},{"id":"party","name":"Party","emoji":"🎉","priceRupees":20,"animated":true},{"id":"love-eyes","name":"Love eyes","emoji":"😍","priceRupees":25,"animated":true},{"id":"star-eyes","name":"Star eyes","emoji":"🤩","priceRupees":30,"animated":true},{"id":"cool","name":"Cool","emoji":"😎","priceRupees":30,"animated":true},{"id":"heart-hands","name":"Heart hands","emoji":"🫶","priceRupees":25,"animated":true},{"id":"rocket","name":"Rocket","emoji":"🚀","priceRupees":40,"animated":true},{"id":"crown","name":"Crown","emoji":"👑","priceRupees":50,"animated":true},{"id":"diamond","name":"Diamond","emoji":"💎","priceRupees":40,"animated":true}]' WHERE "superStickers" = '[]';

ALTER TABLE "Payment" ADD COLUMN "superStickerAnimated" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Payment" ADD COLUMN "supporterId" TEXT REFERENCES "Supporter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SuperChat" ADD COLUMN "supporterId" TEXT REFERENCES "Supporter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SuperChat" ADD COLUMN "supporterUniqueId" TEXT;
ALTER TABLE "SuperChat" ADD COLUMN "monthlyRank" INTEGER;

CREATE INDEX "Payment_supporterId_idx" ON "Payment"("supporterId");
CREATE INDEX "SuperChat_supporterId_idx" ON "SuperChat"("supporterId");
