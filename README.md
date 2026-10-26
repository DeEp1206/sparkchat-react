# SuperHype (React + Node.js version)

Same product as the Next.js/TypeScript build — same rule at the center of it all:
**the streamer controls the theme, viewers cannot.** This version is split into two
plain-JavaScript projects instead of one TypeScript one:

- `server/` — Node.js + Express + Socket.IO + Prisma (the API and realtime layer)
- `client/` — React (Vite) + plain CSS (no Tailwind, no TypeScript)

They're separate processes talking over HTTP + a websocket, which is the honest
architecture once you're not using a framework like Next.js that blends frontend and
backend into one server.

## Why two `npm install`s

`server/` and `client/` are independent Node projects with their own `package.json`.
Run commands from inside each folder (or open two terminals).

## Getting it running

**Terminal 1 — backend:**
```bash
cd server
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run seed        # optional: creates demo@sparkchat.dev / password123
npm run dev
```
This starts the API + Socket.IO server on `http://localhost:4000`.

**Terminal 2 — frontend:**
```bash
cd client
npm install
npm run dev
```
This starts Vite on `http://localhost:5173` with `/api` and `/socket.io` proxied to
the backend, so cookie-based login works without any cross-origin cookie headaches.
Open `http://localhost:5173` — that's the app.

### Password reset email

Streamer and supporter login pages include a **Forgot password?** link. To send
reset links by email, configure `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`,
`SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` in `server/.env` (see
`server/.env.example`). Reset links expire after 30 minutes, work once, and
changing a password signs out that account's existing sessions. In local
development without SMTP configured, the server prints a private reset link
to its terminal instead of returning the token to the browser.

As before, this code was written and reviewed without ever running `npm install`
(no network access in the environment that wrote it), so treat it as complete-but-
unverified rather than tested.

## What changed vs. the Next.js/TypeScript version — and what didn't

**Didn't change:**
- Database schema (identical `prisma/schema.prisma`)
- The payment pipeline: create → provider-verified → idempotent SuperChat creation →
  broadcast, with the same mock/sandbox provider and the same Razorpay stub
- The theme engine as data + one shared `SuperChatCard` component
- Tier resolution, moderation, analytics, demo mode, realtime sync-on-join —
  all the same logic, just written as `.js`/`.jsx` instead of `.ts`/`.tsx`

**Changed, because plain React ≠ Next.js:**
- **No more API routes living next to pages.** Next.js let one project be both
  frontend and backend; plain React is frontend-only, so the backend is now a
  standalone Express app (`server/`) that the client calls over `fetch`.
- **No more built-in file-based routing.** `react-router-dom` handles `/`,
  `/dashboard/:streamId`, `/watch/:slug` in `client/src/App.jsx`.
- **No more Tailwind utility classes.** Every component has a matching plain `.css`
  file (e.g. `SuperChatCard.jsx` + `SuperChatCard.css`) using CSS variables for the
  base palette (see `client/src/styles/global.css`) and inline `style` props for
  anything that has to be dynamic per-theme/per-tier (colors, gradients, glow) since
  those values come from data, not fixed classes.
- **Theme data is duplicated, not shared.** `server/lib/themeEngine/themes.js` and
  `client/src/themeEngine/themes.js` are the same content in two files, because a
  plain two-project split (as opposed to a monorepo with a shared package) doesn't
  have an easy way to import server code into the client bundle. If you want a single
  source of truth, turn this into an npm workspace and move `themeEngine` into a
  `packages/shared` folder both sides import.
- **CORS is real now.** Since client and server are different origins in a classic
  setup, `server.js` sets `cors({ origin: APP_BASE_URL, credentials: true })` and
  Vite's dev proxy keeps them same-origin anyway during development. In production,
  serve both behind the same reverse-proxy domain, or configure CORS deliberately if
  you want them on separate domains.

## Requirement audit

Same status as the Next.js version: fully implemented auth/ownership, theme engine,
configurable tiers, independent per-card timers, realtime sync, moderation, analytics,
demo mode, QR/share, and the full payment pipeline including webhook idempotency. The
Razorpay adapter's two REST calls remain a clearly-marked stub (see
`server/lib/payments/razorpayProvider.js`) — webhook signature verification for it is
fully implemented, per the same reasoning as before: no faking a real gateway.
