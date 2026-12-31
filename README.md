# smart-tablet

A family dashboard on a cheap Android photo frame (PF1007L, Android 6), fed by a single Cloudflare Worker.

## Credit

This project is built on **[wesbos/photo-frame-dashboard](https://github.com/wesbos/photo-frame-dashboard)**
by [Wes Bos](https://github.com/wesbos) (MIT). The frame unlocking and rooting guides, the kiosk app and the
original dashboard are all his project and its contributors' work. His original README is kept as
[README.upstream.md](README.upstream.md), and the [licence](LICENSE) is unchanged.

The `/api/frame` idea follows [aoeu10/photo-frame-dashboard-server](https://github.com/aoeu10/photo-frame-dashboard-server) (MIT),
reimplemented here as a Worker.

## What's different here

- **Live data:** Google Calendar (secret iCal links), an iCloud shared album, Open-Meteo weather, LIFX lights
  and TickTick lists.
- **Notes:** a Notes tab, with the latest note on Today. Stored in a Durable Object.
- **Dashboard updates:** the live frame checks for new JavaScript and CSS every hour once idle for
  30 seconds. It waits for dialogs to close and verifies the new files before reloading. To refresh
  manually, hold the sidebar clock for 1.2 seconds and tap **Reload**. Both paths keep the current tab.
- **Dark theme** from 8 PM to 7 AM, with muted accent colours.
- **Trimmed UI:** Today, Calendar, Tasks, Notes, Photos and Lights. No demo controls.

Without `?key=` in the address the page still shows the original mock data.

## Layout

| Path | What it is |
| --- | --- |
| `dashboard/worker/index.js` | The Worker: `/api/frame`, `/api/lights`, `/api/tasks`, `/api/notes` |
| `dashboard/js/live.js` | Connects the page to those endpoints |
| `dashboard/js/theme.js`, `dashboard/css/dark.css` | Dark theme |
| `tools/` | Setup and test scripts |
| `HANDOFF.md` | State of our frame and how to get back into it |

## Deploy

Pushing to `main` deploys automatically when `dashboard/` changes ([workflow](.github/workflows/deploy.yml)). It needs two
GitHub Actions secrets: `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit, expires 2027-12-30) and
`CLOUDFLARE_ACCOUNT_ID`. To deploy by hand instead:

```sh
cd dashboard
npm install
npx wrangler login
npm run deploy
```

Set each secret with `npx wrangler secret put NAME` (for local `npx wrangler dev`, put them in
`dashboard/.dev.vars`, which is gitignored):

| Secret | Value |
| --- | --- |
| `FRAME_KEY` | A long random string. The private link is `https://<worker>/?key=<FRAME_KEY>` |
| `ICS_URLS` | One `Name=https://….ics` per line. Repeat a name to merge feeds into one lane and color. Matching ignores case and surrounding spaces. The first feed wins for duplicate event UIDs within a lane, with each recurring occurrence counted separately. |
| `ICLOUD_TOKEN` | The ID at the end of an iCloud shared album's public link |
| `LIFX_TOKEN` | Personal access token from cloud.lifx.com |
| `TICKTICK_TOKEN` | Created by `node tools/ticktick-auth.cjs` |
| `TICKTICK_LISTS` | Comma-separated TickTick project IDs in display order, e.g. `id:abc,id:def`. Renames appear on the next refresh. Legacy names still work but won't follow renames. |

The two TickTick/calendar helpers read a `secrets.txt` (gitignored) from the repo root or the folder above it.
The weather location is hardcoded in `dashboard/worker/index.js`.

**Anyone with the private link** can see the calendar and photos, switch the lights, and add or remove tasks
and notes. Never commit it.

## Pointing a frame at it

Root the frame and install the kiosk as described in Wes's guides. Android 6 also needs the GTS Root R1/R4 and
ISRG Root X1 certificates to reach the Worker (`tools/build-cacerts.cjs`, see
[docs/si006-uhale.md](docs/si006-uhale.md)). Then:

```sh
adb shell "am start -n com.wesbos.homehq/.MainActivity --es url 'https://<worker>/?key=<FRAME_KEY>'"
```

## Updating from upstream

```sh
git remote add upstream https://github.com/wesbos/photo-frame-dashboard   # once
git fetch upstream && git merge upstream/main
```
