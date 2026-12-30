# Pace: notes for whoever edits this next

Plain JavaScript, no framework and no build step. The owner does not code: explain in
plain words, and keep it that way.

- `src/` is the server (Cloudflare Worker + D1). `db.js` creates its own tables.
- `public/` is the app. `public/js/time.js`, `tags.js`, `actions.js` run in both places.
- All data is rows of `{kind, id, data}`. The kinds are listed once, in `KINDS` in `tags.js`.
- Each window registers itself in `nav.js` with `mount`, `draw` and `leave`. `home.js` is the
  main one. Use `fill(el, ...)` from `ui.js` to redraw, never `replaceChildren` with lists.
- Write through `put`, `patch`, `remove` in `store.js`; wrap in `undoable` and offer Undo.
- Calendar: `calendar.js` draws the seven views and the zoom (positions are `--t`/`--s` minutes times
  `--hour`, so zooming only changes one number); `hands.js` is every drag, key and right click;
  `series.js` is the pure maths for repeats, lanes and gaps; `ics.js` reads and writes .ics.
- Today: every block is one entry in `BLOCKS` in `blocks.js` (add one there and it is on the shelf).
  The owner's layout is `home` in settings.
- To do: one list, `dump` rows (it grew out of Dump, hence the name). `tasks.js` thinks and is tested, `todo.js` draws.
  Tick only through `finish()`, which brings repeating ones back. `note` on a to-do ties it to a note.
- The bar at the top right is `drawMood` in `year.js`: three dots everywhere, the pie and the pen on Today only.
- Colour: always ask `colorOf(x)` in `colors.js`: its own colour, else its subject's, else its kind's. Kinds and
  their shades are in `tags.js`. A subject (`subject` rows) is a word and a colour; a block belongs to it when
  the word is in its name, or by hand (`subject`: an id, or '' for none). Exams keep theirs.
- Quotes: `quotes.js`. Only add a real person's line when its source can be found; Pace's own have no name.
  The Deadlines widget reads `soon()` in `plan.js`.
- Notifications: `public/js/reminders.js` decides what is due (pure; Settings and the tests run whole days through
  it), `src/push.js` asks it every minute and sends, `src/webpush.js` seals each one for its device (RFC 8291, checked
  against the standard's example), `sw.js` shows it and handles its buttons, `public/js/push.js` is turning it on and
  Settings. A new kind of reminder is a few lines in `due()`: give it a `key` (once) and a `tag` (replaces the last).
- Today's layout: `settle`/`settleRows` in `today.js`. `home` holds `{ id, w, h?, tiny? }`, widths out of 60. With no `h`
  or `tiny` anywhere CSS does it all; otherwise rows are 8px steps. `rows` on a block lets its list fill the box; `TINY`
  in `blocks.js` lists what may be an icon.
- Alarms: `public/js/alarms.js` decides what is due for both sides; the server rings the phone
  through ntfy (`src/push.js`), the open app rings by itself (`ring.js`, also the Alarms window). Loud ones repeat until
  `answered` is written in that day's `log`. `only` on an alarm changes single days. The ntfy
  buttons call `/api/bell/answer` with a one-time code. Sleep is `night` rows from two buttons.
- Phone styles are one block in `app.css`: Today shows one part at a time, the dot sits in the bar.
- Personal details live in the owner's data (Settings, You), never in this repository.
- AIs: `ais` in `meta` is a list in the order they are asked (`askInTurn` in `src/ai.js`). The next is asked
  only when one fails, never because it is slow. Free plans count every token, so keep `RULES` short.
- `parse.js` is the backup reader. When `sure()` says no it must say so, never guess. `trial.js` holds the
  sentences it must get right, also used by "Test my AI". Add any sentence that goes wrong in real life.
- AI output only ever becomes "actions", checked in `actions.js`, previewed, then confirmed.
- Times are minutes after midnight in the owner's local time; dates are "YYYY-MM-DD".
- **After any change in `public/`, run `npm run stamp`** or devices keep the old version. New
  files in `public/js` also go in `SHELL` in `sw.js`. A test checks both.
- The day changes at midnight, everywhere: always ask `today()`, never remember it. `wake()` in `main.js` runs
  whenever Pace is looked at again: it redraws first, then syncs, then looks for a new version.
- `sync()` in `store.js` must never get stuck or call something sent that was not. `test/fresh.mjs` covers
  midnight, sleeping devices, frozen connections and two copies on one device.

Design: dark room, one lamp. Bright colour is only for what matters right now.
Voice: calm, dry, short. No guilt, no exclamation marks, no snooze button anywhere.

`peak.js` paints the mountain behind everything, by the hour; on Today the climber's height is
the share of today that is done. `scene.js` is the ridge on the calendar: one person with a
lamp standing at the current time, a lantern per event. Headings are Fraunces, numbers Doto. Mood colours were
picked to stay apart for colour-blind eyes; unmarked days stay dark unless switched on.

Checks: `npm test`. With `npm run dev` running on an empty database: `npm run test:e2e`.
`test/push.mjs` covers notifications, `calendar.mjs` dragging and zoom, `home.mjs` editing Today, `ai.mjs` several AIs, `fresh.mjs` stale data,
`look.mjs` quotes and colours, `todo.mjs` the to-do list,
`sizes.mjs` resizing and icons, and
`windows.mjs` the other windows; each needs its
own empty server (`PORT`, and `STATE` for its `--persist-to` folder).
