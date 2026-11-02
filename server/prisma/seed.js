import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_TIERS } from "../lib/tiers.js";
import { DEFAULT_THEME_ID } from "../lib/themeEngine/themes.js";

const db = new PrismaClient();

async function main() {
  const email = "demo@sparkchat.dev";
  const existing = await db.streamer.findUnique({ where: { email } });
  if (existing) {
    console.log("Seed data already present, skipping.");
    return;
  }

  const passwordHash = await bcrypt.hash("password123", 12);
  const streamer = await db.streamer.create({ data: { email, passwordHash, displayName: "Demo Streamer", uniqueName: "demo_streamer" } });

  const stream = await db.stream.create({
    data: {
      title: "Friday Night Ranked",
      slug: "demo-stream",
      streamerId: streamer.id,
      activeThemeId: DEFAULT_THEME_ID,
      tierConfig: JSON.stringify(DEFAULT_TIERS),
      settings: JSON.stringify({ soundEnabled: true, animationIntensity: "medium", maxMessageLength: 200, maxVisibleSuperChats: 5 }),
    },
  });

  console.log("Seeded demo account:");
  console.log(`  email:     ${email}`);
  console.log(`  password:  password123`);
  console.log(`  dashboard: (open the app and log in — dashboard is at /dashboard/${stream.id})`);
  console.log(`  viewer:    /watch/${stream.slug}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
