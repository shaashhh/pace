# Pace: notes for whoever edits this next

Plain JavaScript, no framework and no build step. The owner does not code: explain in
plain words, and keep it that way.

- `src/` is the server (Cloudflare Worker + D1). `db.js` creates its own tables.
- `public/` is the app. `public/js/time.js`, `tags.js`, `actions.js` run in both places.
- All data is rows of `{kind, id, data}`. The kinds are listed once, in `KINDS` in `tags.js`.
- Each window registers itself in `nav.js` with `mount`, `draw` and `leave`. `home.js` is the
  main one. Use `fill(el, ...)` from `ui.js` to redraw, never `replaceChildren` with lists.
- Write through `put`, `patch`, `remove` in `store.js`; wrap in `undoable` and offer Undo.
- AI output only ever becomes "actions", checked in `actions.js`, previewed, then confirmed.
- Times are minutes after midnight in the owner's local time; dates are "YYYY-MM-DD".
- **After any change in `public/`, run `npm run stamp`** or devices keep the old version. New
  files in `public/js` also go in `SHELL` in `sw.js`. A test checks both.
- Habits and day colours turn over at 5am (`feltDay`), because the owner is up late.

Design: dark room, one lamp. Bright colour is only for what matters right now.
Voice: calm, dry, short. No guilt, no exclamation marks, no snooze button anywhere.

The walk at the top of the calendar (`scene.js`) is the signature: a new ridge each day, one
person with a lamp standing at the current time, a lantern per event. Mood colours were
picked to stay apart for colour-blind eyes; unmarked days stay dark unless switched on.

Checks: `npm test`. With `npm run dev` running on an empty database: `npm run test:e2e`.
`test/push.mjs` covers notifications and `test/windows.mjs` the other windows; each needs its
own empty server (`PORT`, and `STATE` for its `--persist-to` folder).
