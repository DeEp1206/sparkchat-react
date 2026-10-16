/**
 * Local Vite assets should follow the app's current origin. This also fixes
 * older saved URLs such as https://localhost:5173/sounds/example.mp3 when
 * Vite is actually serving the app over HTTP.
 */
export function resolveSoundUrl(url) {
  if (typeof url !== "string" || !url) return url;

  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.hostname === "localhost" && parsed.pathname.startsWith("/sounds/")) {
      return `${window.location.origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    return url;
  }

  return url;
}
