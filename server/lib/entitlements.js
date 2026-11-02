import { db } from "./db.js";
import { DEFAULT_THEME_ID, THEME_MAP, THEMES } from "./themeEngine/themes.js";
import { parseStreamSettings } from "./validation.js";

export const FREE_THEME_ID = DEFAULT_THEME_ID;

export function getFeatureProducts() {
  return [
    ...THEMES.filter((theme) => theme.id !== FREE_THEME_ID).map((theme) => ({
      productId: `theme:${theme.id}`,
      featureKey: `theme:${theme.id}`,
      kind: "theme",
      name: theme.name,
      description: theme.description,
      amountRupees: 50,
      durationMonths: 6,
    })),
    {
      productId: "superchat_reader",
      featureKey: "superchat_reader",
      kind: "reader",
      name: "Super Chat reader",
      description: "Read supporter names and messages aloud on the overlay.",
      amountRupees: 100,
      durationMonths: 6,
    },
    {
      productId: "all_features_monthly",
      featureKey: "all_features",
      kind: "bundle",
      name: "All features",
      description: "Every premium theme and the Super Chat reader, for one month.",
      amountRupees: 200,
      regularPriceRupees: 399,
      durationMonths: 1,
      manualRenewal: true,
    },
  ];
}

export function getFeatureProduct(productId) {
  return getFeatureProducts().find((product) => product.productId === productId) || null;
}

export async function getStreamerEntitlements(streamerId, now = new Date()) {
  const rows = await db.streamerEntitlement.findMany({
    where: { streamerId, expiresAt: { gt: now } },
    select: { featureKey: true, expiresAt: true },
  });
  return Object.fromEntries(rows.map((row) => [row.featureKey, row.expiresAt.toISOString()]));
}

export async function hasFeatureEntitlement(streamerId, featureKey, now = new Date()) {
  if (!featureKey || featureKey === `theme:${FREE_THEME_ID}`) return true;
  const featureKeys = featureKey === "all_features" ? ["all_features"] : [featureKey, "all_features"];
  return Boolean(await db.streamerEntitlement.findFirst({
    where: { streamerId, featureKey: { in: featureKeys }, expiresAt: { gt: now } },
    select: { id: true },
  }));
}

export async function getThemeEntitlementExpiry(streamerId, themeId, now = new Date()) {
  if (!themeId || themeId === FREE_THEME_ID) return null;
  const rows = await db.streamerEntitlement.findMany({
    where: { streamerId, featureKey: { in: [`theme:${themeId}`, "all_features"] }, expiresAt: { gt: now } },
    select: { expiresAt: true },
  });
  return rows.length ? new Date(Math.max(...rows.map((row) => row.expiresAt.getTime()))) : null;
}

export async function resolveActiveTheme(stream) {
  if (stream.activeThemeId === FREE_THEME_ID) return FREE_THEME_ID;
  if (THEME_MAP[stream.activeThemeId] && await hasFeatureEntitlement(stream.streamerId, `theme:${stream.activeThemeId}`)) {
    return stream.activeThemeId;
  }
  await db.stream.update({ where: { id: stream.id }, data: { activeThemeId: FREE_THEME_ID } });
  return FREE_THEME_ID;
}

export async function getEffectiveStreamSettings(stream) {
  const settings = parseStreamSettings(stream.settings);
  if (!settings.readSuperChatsInHindi) return settings;

  const now = new Date();
  const entitlements = await db.streamerEntitlement.findMany({
    where: { streamerId: stream.streamerId, featureKey: { in: ["superchat_reader", "all_features"] }, expiresAt: { gt: now } },
    select: { expiresAt: true },
  });
  if (!entitlements.length) {
    return { ...settings, readSuperChatsInHindi: false };
  }
  return {
    ...settings,
    readSuperChatsExpiresAt: new Date(Math.max(...entitlements.map((item) => item.expiresAt.getTime()))).toISOString(),
  };
}

export function addMonthsClamped(date, months) {
  const source = new Date(date);
  const target = new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth() + months, 1,
    source.getUTCHours(), source.getUTCMinutes(), source.getUTCSeconds(), source.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(source.getUTCDate(), lastDay));
  return target;
}
