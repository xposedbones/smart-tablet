# Handoff: our frame

_Last updated 2026-12-30. Setup and code layout are in [README.md](README.md)._

## State
- The frame runs the deployed Worker (`home-dashboard`). Calendar, album, weather, lights, tasks and notes are live.
- Dark theme 8 PM to 7 AM. The red night clock (2 idle minutes, 10 PM to 6 AM) is upstream behaviour, unchanged.
- Backlight already follows the light sensor (Android auto brightness).
- TickTick token expires about 2027-06-28.
- Not yet tested: power-cycle, and a real TickTick add/complete by the owner.

## The frame
- PF1007L / Allwinner A33, Android 6.0.1, firmware `...PF1007L-V10-1680.0.20260903`, AiMOR 6.2.14.
- Root USB ADB is persistent. Needs a USB-A to USB-C **data** cable.
- `adb reboot` hangs on these units: unplug for 5 s instead.
- Git Bash rewrites device paths: `export MSYS_NO_PATHCONV=1`.

## Done on the frame
- Full verified eMMC backup (kept outside git).
- Kiosk `com.wesbos.homehq` set as Home; WebView 44 upgraded to 106 (stock kept at `/system/homehq-stock-webview`).
- AiMOR, updater and test app disabled; `su` hardened (06750).
- Added CA roots `f013ecaf.0`, `5acf816d.0`, `6187b673.0` to `/system/etc/security/cacerts`.
- French (Canada) keyboard enabled alongside English.

## Ways back
- Two-finger hold on screen (1.5 s) opens kiosk controls, including Android settings.
- Bundled mock dashboard: `am start -n com.wesbos.homehq/.MainActivity --es url 'http://127.0.0.1:8765/'`.
- Remove the added certificates: remount `/system` read-write and delete those three files.

## Testing
- `node tools/test-notes.cjs <base url>` checks the notes API and cleans up after itself.
- `node tools/device-theme-check.cjs` screenshots each tab in dark mode; launch the kiosk with `--ez debug true`
  first, and relaunch it without afterwards.

**Rule:** ask the owner before each new write to the frame, and back up before writing.
