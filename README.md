# LiftLog

A fast, offline-first personal workout tracker built as an iPhone-friendly PWA.

**Stack:** React 18 · TypeScript · Vite · plain CSS (CSS variables) · React Router · Lucide · Supabase (optional sync) · IndexedDB.
**Dependencies at runtime:** 5 (react, react-dom, react-router-dom, lucide-react, @supabase/supabase-js — the latter lazy-loaded only when sync is on).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ (service worker active)
npm run verify     # the one check: lint, types, unit tests, build, browser tests
```

The app works fully **without** Supabase: everything is stored on the device in IndexedDB.

## Live setup

- **Supabase project:** `liftlog` (`tqbldynnwryogarysijp`, us-east-1, free tier). Schema from `supabase/migrations/` is applied.
- **Client config:** `.env.production` holds the project URL and *publishable* key. These are public by design (they ship in the browser bundle); Row Level Security is what protects the data.
- **Hosting:** Vercel project `liftlog` (production: https://liftlog-ulykbek-s-projects.vercel.app), auto-deploying from `main` (`vercel.json` sets the build and cache headers for the service worker).

## Turn on cloud sync (Supabase) for a new project

1. Create a Supabase project.
2. Run every file in `supabase/migrations/` in order (SQL editor, or `supabase db push`).
3. Authentication → Providers → Email: enabled. Turning off "Confirm email" is optional (makes sign-up instant).
4. Create `.env.local`:
   ```
   VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY
   ```
5. Rebuild, open Settings → sign in. Existing local data is uploaded on first sign-in.

Email + password is used deliberately: magic links open in Safari, not in the Home Screen app, and iOS keeps those two storages separate.

## Deploy + install on iPhone

Deploy `dist/` to any static host (Vercel, Netlify, Cloudflare Pages). Hash routing (`#/history`) means no rewrite rules are needed. HTTPS is required for the service worker.

On iPhone: open the URL in Safari → Share → **Add to Home Screen**. It launches full-screen, respects the notch/home-indicator safe areas, and opens offline.

## How it's built

```
src/
  app/App.tsx            routes, launch-time workout restore
  lib/db.ts              in-memory store ⇄ IndexedDB, outbox (single source of truth)
  lib/storage.ts         tiny IndexedDB wrapper (localStorage fallback)
  lib/actions.ts         all writes: routines, workouts, sets, timers, skips
  lib/queries.ts         derived data: history index, previous performance, PRs, calendar
  lib/sync.ts            background push/pull with Supabase
  components/            Sheet, Stepper, SetTable, SortableList, LineChart, …
  features/              home · routines · workout · progress · history · settings
  styles/                variables.css (design tokens), global, components, features
supabase/migrations/     schema, RLS, sync triggers
public/                  manifest, service worker, icons
```

### Key decisions

- **Sign-in first.** With Supabase configured, the app opens on the sign-in screen. The session is stored on the device and refreshed automatically; only an explicit sign-out (or a revoked session) logs you out. Offline launches use the saved session.
- **App frame layout.** The document never scrolls; content scrolls inside a fixed frame and the tab bar is a normal flex child. This keeps iOS Safari's toolbar and rubber-band scrolling from moving the tab bar.
- **The split is a rotation, not a calendar.** `routines.rotation` holds day ids and rest days in training order, plus where the split stood when it was last edited. The next workout is found by replaying completed workouts through it (`src/lib/rotation.ts`); weekdays play no part. Rest slots are a hint and never block. With no saved rotation, one is derived from the old weekday schedule.
- **The top edge.** iOS 26 blurs content under a translucent status bar. The app uses the `default` status bar plus a solid fixed strip (`#top-band` in `index.html`). Don't add a transform, filter or opacity to it. iOS reads the status-bar setting only when the app is added to the Home Screen.
- **Opening never waits for the network.** The saved login on the device opens the app; Supabase renews it in the background (`startSync`). The loading screen is plain HTML in `index.html`, so it shows before any script.
- **Colour.** Greys plus one accent (`--accent`, plate yellow), used only for the main action, the next workout, a running rest and records. Finished things are white.
- **Motion** lives in `src/styles/motion.css` and only explains where something came from. Tabs switch in 100ms or less. Reduce Motion turns it off.
- **Local-first.** Every tap writes to memory and IndexedDB immediately; the UI never waits for the network. Changed rows go into an outbox that syncs in the background.
- **Timers use timestamps, never intervals.** The workout keeps `started_at`, `paused_at`, `total_paused_seconds`; the rest timer keeps `endsAt`. Displayed time is recomputed from `Date.now()` on every tick and whenever the app becomes visible, so locking the phone or switching apps doesn't drift it.
- **History is immutable to routine edits.** Starting a workout snapshots each exercise's name, equipment, type and targets into `workout_exercises`. Renaming an exercise or changing 3 → 4 sets never rewrites old sessions.
- **Prefill, never auto-complete.** New sets copy weight and reps from the same set number last time (extra sets repeat the last one). They stay unchecked.
- **Weights are stored in kg** and converted for display. Switching units never changes data. Each exercise can override the unit (e.g. a machine labelled in kg).
- **Variations stay separate.** Cable Fly and Machine Fly are separate exercises; `category` is only for grouping.
- **Unknown ≠ zero.** Empty fields are `null`. Sessions have a `source` ('app' | 'import') so a future Apple Notes import can store incomplete data honestly.
- **Skips and rest days are `day_logs`**, never workouts. They don't count toward stats and don't move the split.
- **Sync conflicts:** client-generated UUIDs make uploads idempotent (no duplicate sessions on retry). Newest `updated_at` wins on both sides; a database trigger refuses stale overwrites. Deletes are soft (`deleted_at`) so they sync.
- **Estimated 1RM** uses Epley, only for weight × reps sets of 1–12 reps, and is labelled as an estimate.

### Rest-over alert

One notification only: **"Rest over"**, delivered at the moment the rest timer ends while LiftLog is in the background (phone locked or another app open). Turn it on in Settings → Notifications (the app must be installed to the Home Screen).

- It's a normal (non-silent) notification, so a muted iPhone vibrates for it — as long as LiftLog's notifications have Sounds on and *Settings → Sounds & Haptics → Haptics* is set to play in Silent Mode.
- Tapping it opens the workout screen, whether LiftLog was running, suspended or closed.
- Coming back to the app before the timer ends cancels it; the in-app timer chimes instead.
- Server side: `push_subscriptions` + `notification_schedule` tables (RLS), a `pg_cron` job every 2 s that only wakes the `push` Edge Function when an alert is due, and a dependency-free Web Push sender (`supabase/functions/push/webpush.ts`, RFC 8291/8292). VAPID keys are generated inside Supabase on first use and never leave the server.

### iPhone caveats worth knowing

- iOS suspends JavaScript in the background; the rest-over alert therefore comes from the server as a push notification (see above). Without notifications enabled, the app shows "Rest is over" the moment you come back and the time is exact.
- iOS may clear site data for web apps that go unused for several weeks. Installing to the Home Screen and turning on sync protects against this. The app also asks for persistent storage.
- Screen wake lock keeps the display on during a workout on iOS 16.4+.

## Tests

`npm run verify` runs everything. Browser tests are in `e2e/` (Playwright, iPhone-sized, no account needed), unit tests in `src/lib/__tests__/`. Every browser test also fails on a console error. The status-bar blur itself can only be checked on a real iPhone.

## Later phases (not built yet)

- Apple Notes / CSV **import** (the data model is ready: nullable values, `source = 'import'`)
- Non-gym activity logging (futsal, walks): `activity_logs` table exists
- Light theme
