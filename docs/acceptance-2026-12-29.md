# Acceptance criteria: rotation, reorder, units, top blur, redesign

Branch `workout-rotation-redesign`. Nothing reaches `main` (the live site) or the live database until Ulugbek accepts it.

## 1. Next workout follows the last workout
- [ ] Home shows the workout that comes after the last completed one in the split. The weekday plays no part.
- [ ] PPLRULR works: after Legs comes Upper, with a rest day between; after the last slot it wraps to the first.
- [ ] The same training day can appear more than once in a split (PPLPPLR) and the position is still right.
- [ ] Training out of order moves the split on from what was actually done.
- [ ] Rest slots never block training: Home says when a rest day is due, and the next workout can still be started.
- [ ] Skipping logs the skip and does not move the split.
- [ ] Ready-made splits (PPLRULR, PPL, PPLPPLR, Upper/Lower, Full body, body-part) plus free editing: add, remove, repeat and drag training days and rest days.
- [ ] Choosing a ready-made split reuses existing days, never deletes a day or its exercises, and can be undone.
- [ ] The existing Mon-Sat schedule becomes Push, Pull, Legs, Rest, Upper, Legs, Rest with no setup.

## 2. Reorder exercises mid-workout
- [ ] Exercises can be dragged into a new order while a workout runs. Logged sets, the open exercise and the rest timer are untouched.
- [ ] The order survives closing the app. The saved routine does not change.

## 3. No blur at the top
- [ ] No `black-translucent` status bar; a solid full-width fixed strip (over 10px) sits at the top of every page.
- [ ] Content never shows through the strip. The tab bar stays fully on screen.
- [ ] (iPhone only, Ulugbek checks) no blur after re-adding the app to the Home Screen.

## 4. lb / kg any time
- [ ] An lb/kg switch is on the workout screen, one tap, for every exercise with a weight.
- [ ] Inputs, previous sets and last-time text convert at once. Stored weights do not change; switching back gives the original numbers.
- [ ] Switching while a field is focused cannot save a number in the wrong unit.

## 5. Redesign (No AI Slop + UX/UI prompts)
- [ ] Two quiet colours plus one accent, used only for the main action, the next slot, the running rest time and records.
- [ ] None of rule 14's tells: no all-caps eyebrow labels, no dots between words, no sparkle icon, no card around everything, no pulsing dot, no fade-up on every list.
- [ ] One filled primary button per screen, and its label says what happens.
- [ ] Icons in headers have labels. Tap targets are at least 44px.
- [ ] Discard, delete and erase are press-and-hold, with keyboard support.
- [ ] Search forgives typos. Sign-in checks each field when you leave it.
- [ ] Tab switching takes 100ms or less. Reduce Motion is respected.
- [ ] No sideways scroll at 360px. No console errors.

## 6. Opening and connection (added 2026-12-29)
- [ ] The app opens from the phone at once. It never waits for the server, also when the saved login needs renewing.
- [ ] A loading screen shows from the first moment, and after 6 seconds explains itself and offers Try again.
- [ ] No connection never signs you out and never blocks training. A notice says so, and goes away by itself.
- [ ] Wifi without internet is told apart from wifi off.
- [ ] Signing in without a connection, and pages that were never downloaded, show a clear message instead of an error or a blank screen.

## Every change
- [ ] `npm run verify` passes: lint, typecheck, unit tests, build, browser tests.
- [ ] A separate agent has reviewed the diff against this list (at most 3 rounds of fixes).
