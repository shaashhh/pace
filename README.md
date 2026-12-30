# Pace

A quiet planner for one person: today, calendar, goals, habits, a map of priorities, a wall of day
colours, notes and lists, insights, reminders, a chat that turns messy sentences into
all of those, and a Start button that asks for five minutes.

Runs for free on Cloudflare. Your data sits in your own Cloudflare database, and
each device keeps a copy so it works offline.

## Put it online

1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com) (free plan).
2. Go to **Workers & Pages**, create an application, and import this GitHub repository.
3. Leave the build command empty and the deploy command as `npx wrangler deploy`.
   The project name must be `pace`, the same as in `wrangler.jsonc`.
4. Deploy. The database creates itself. Open the `workers.dev` address it gives you
   **straight away** and set your passphrase: the first person to open it owns it.
   There is no reset, so write the passphrase down.

Every later push to `main` updates the app. Open copies reload themselves.

## Connect an AI (optional)

Settings, then Assistant. Free keys: [console.groq.com](https://console.groq.com) and
[aistudio.google.com](https://aistudio.google.com). Any provider that speaks the OpenAI
format works too, and so does the Claude API. Add several: the first answers, and the next
steps in when it fails or hits its limit. "Test my AI" gives each a score on 18 messy
sentences. With no AI, plain sentences like "yoga 4-5pm every tuesday this month" still work.

Keys are stored in your database and never sent back to a browser. Never put it in
this repository.

## Notifications

Settings, then Notifications, on each device you want them on. On an Android phone, install Pace
from Chrome's menu first and let Chrome use the battery without limits. What is sent is sealed
for that device: the push service in between cannot read it.

## Loud alarms (optional)

A web page cannot ring a sleeping phone, so Pace asks the free
[ntfy](https://ntfy.sh) app to. The steps are in the Alarms window. ntfy sees the alarm's name. The wake-up notification has
an "I'm up" button that stops it for good and notes the time.

## Install it

- Laptop: open the address in Chrome or Edge, then the install icon in the address bar.
- Android: open it in Chrome, menu, **Add to Home screen**, Install.

Then Settings, Nudges, Turn on, once per device.
