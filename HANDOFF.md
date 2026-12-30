# Handoff

_Last updated 2026-12-30, around noon. Setup and code layout are in [README.md](README.md)._

## What's left

1. **Confirm CI/CD works (in progress).** `.github/workflows/deploy.yml` is pushed (commit `f5127cf`) and both
   GitHub secrets are saved, but
   [run #1](https://github.com/xposedbones/smart-tablet/actions/runs/52796543999) sat **Queued** for over
   10 minutes and never started. The page showed no error and githubstatus.com reported all operational.
   Cause unknown.
   - Check the run. If still queued, cancel it and use "Run workflow" (`workflow_dispatch` is enabled).
   - If it stays queued, look at the account's Actions settings, billing and spending limit.
   - Once it runs, confirm the deploy step succeeds. **The token has never been used for a real deploy**: it
     verifies as active but has only *Workers Scripts: Edit*. A permission error would mean adding what
     wrangler names.
   - Until then, deploy by hand: `cd dashboard && npm run deploy` (wrangler is logged in on this PC).
2. **Owner still to try** (ask, don't assume):
   - Add and complete a real TickTick task from the frame (only tested with intercepted requests).
   - Write a note on the frame.
   - Power-cycle the frame and check it returns to the dashboard by itself.

Nothing else was requested. Small things noticed, not asked for: hourly weather icons sit tight against their
labels; on an empty day the calendar's "Nothing on the calendar" text is crossed by the now-line.

## State

- Worker `home-dashboard` is deployed and the frame runs it: calendar, album, weather, LIFX lights, TickTick
  tasks, notes.
- Dark theme 8 PM to 7 AM with muted accents and a 50% desaturated photo on Today. The red night clock
  (2 idle minutes, 10 PM to 6 AM) is upstream behaviour, unchanged.
- Backlight follows the light sensor (Android auto brightness).
- French (Canada) keyboard enabled alongside English.
- Expiry: TickTick token about 2027-06-28; Cloudflare deploy token ("smart-tablet GitHub deploy") 2027-12-30.

## Where things are (this PC)

- Repo: `C:\Users\sa_pu\smart-tablet\repo`. `origin` = xposedbones/smart-tablet (private as far as we can tell),
  `upstream` = wesbos/photo-frame-dashboard (push disabled).
- Git push uses Windows OpenSSH and its agent (set as `core.sshCommand` in this repo). Git Bash's own ssh fails.
- Secrets are **outside git**: `..\secrets.txt`, `..\frame-url.txt` (private dashboard link) and
  `dashboard\.dev.vars`. Never print or commit them.
- Frame backups: `..\frame-backups\` (full eMMC image in `20260903`, pre-change certs and settings in
  `20261230-before-worker`).
- No `gh` CLI and no Python. Node is installed. `browse` (CLI, in Git Bash) drives the owner's Chrome, signed in
  to GitHub and Cloudflare. A password manager popup sometimes blocks it: `browse press Escape --tab <id>`.

## The frame

- PF1007L / Allwinner A33, Android 6.0.1, firmware `...PF1007L-V10-1680.0.20260903`, AiMOR 6.2.14.
- Root USB ADB is persistent. Needs a USB-A to USB-C **data** cable.
- `adb reboot` hangs on these units: unplug for 5 s instead.
- Git Bash rewrites device paths: `export MSYS_NO_PATHCONV=1`.
- Reload after a deploy:
  `adb shell 'am force-stop com.wesbos.homehq; am start -n com.wesbos.homehq/.MainActivity'`

## Done on the frame

- Full verified eMMC backup.
- Kiosk `com.wesbos.homehq` set as Home; WebView 44 upgraded to 106 (stock kept at `/system/homehq-stock-webview`).
- AiMOR, updater and test app disabled; `su` hardened (06750).
- Added CA roots `f013ecaf.0`, `5acf816d.0`, `6187b673.0` to `/system/etc/security/cacerts`.

## Ways back

- Two-finger hold on screen (1.5 s) opens kiosk controls, including Android settings.
- Bundled mock dashboard: `am start -n com.wesbos.homehq/.MainActivity --es url 'http://127.0.0.1:8765/'`.
- Remove the added certificates: remount `/system` read-write and delete those three files.

## Testing

- `node tools/test-notes.cjs <base url>` checks the notes API and cleans up after itself.
- `node tools/device-theme-check.cjs` checks the theme switch times and screenshots each tab in dark mode (into the
  temp folder). Launch the kiosk with `--ez debug true` first, and relaunch without it afterwards.

## Rules

- Ask the owner before each new write to the frame, and back up before writing.
