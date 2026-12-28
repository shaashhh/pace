# Pace: notes for whoever edits this next

Plain JavaScript, no framework and no build step. The owner does not code: explain in
plain words, and keep it that way.

- `src/` is the server (Cloudflare Worker + D1). `db.js` creates its own tables.
- `public/` is the app. `public/js/time.js`, `tags.js`, `actions.js` run in both places.
- All data is rows of `{kind, id, data}`: `event`, `dump`, `session`, `msg`, `settings`.
  New kinds must be added in `src/sync.js` and in `KINDS` in `public/js/settings.js`.
- Write through `put`, `patch`, `remove` in `store.js`; wrap in `undoable` and offer Undo.
- AI output only ever becomes "actions", checked in `actions.js`, previewed, then confirmed.
- Times are minutes after midnight in the owner's local time; dates are "YYYY-MM-DD".
- When adding a file to `public/js`, add it to `SHELL` in `sw.js`.

Design: dark room, one lamp. Bright colour is only for what matters right now.
Voice: calm, dry, short. No guilt, no exclamation marks, no snooze button anywhere.

Planned: day colours and a year grid (unmarked days stay unlit, not red), habits with
charts, a priority graph.

Checks: `npm test`. With `npm run dev` running on an empty database: `npm run test:e2e`.
`test/push.mjs` covers notifications (port 8788, `STATE` is the `--persist-to` folder).
