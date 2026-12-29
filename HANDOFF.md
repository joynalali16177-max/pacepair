# PacePair handoff

State on 29 December 2026. The app code is on `main` at `d8ac28a`. This file is only on the branch `claude/amazing-dirac-yg5hov`, one commit ahead.

## Next job: get the new version onto the phone

- The phone still shows the **old red version**. The new one has a pale lavender header.
- The phone icon's long-press menu says "Delete Bookmark", so it is a web page saved to the Home Screen, not an installed iPhone app. TestFlight does not apply.
- **Not known:** which address that icon opens. It could be a server on the Mac where PacePair was first built, or GitHub Pages.
- GitHub reports a successful Pages deployment of `d8ac28a`. The address should be `https://joynalali16177-max.github.io/pacepair/`, but the cloud session's network blocked it, so nobody has confirmed it.

### Steps

1. On the Mac, find the original PacePair folder. Look for uncommitted changes, unpushed commits, and any local server or build setup. Show them before changing anything.
2. Bring in `main` without losing local work. Run `node --test`; expect 10 passes.
3. Open the Pages address and check that the header is lavender.
4. On the phone, in the **red** app: Settings, **Save a backup**.
5. Open the Pages address in Safari, then Share, **Add to Home Screen**.
6. In the new app: Settings, **Restore a backup**. Reconnect Intervals.icu, because backups leave out the API key.
7. Remove the red icon only after the plan and past runs look right.
8. Anyone else with a copy needs the same address and the same steps.

**Do not delete the red app first.** Plans live in browser storage on the phone, separately for each address.

## What changed

| Area | Change |
|---|---|
| Adaptive plans | Today suggests easing back after missed runs, missed long runs, pain, or runs that feel too hard. Paces can go down as well as up. Nothing changes until accepted. |
| Feedback | Marking a run done asks how it felt, with optional distance and time. |
| Progress tab | Planned against actual distance by week, and recent runs. |
| Beginner plans | Run/walk by effort for 5K and 10K, with no race result needed. |
| Plan tab | Month calendar with one pastel per run type. "Threshold" is now called "tempo". |
| Look | Lavender header, muted violet highlights, pastel workout cards, icon tab bar, Archivo font, new app icon. Light and dark. |

## Look: decisions already made

- Runna is the reference. Pastel colours for run types were asked for.
- Deep indigo with lime was tried and rejected. Soft lavender replaced it.

## Code map

- `engine.js`: paces, plans, `review` (what to suggest), `accept` and `dismiss`. No browser code.
- `app.js`: screens, saved data, Intervals.icu requests.
- `style.css`: colours are variables at the top, with a dark set below them.
- `engine.test.js`: engine tests.
- `sw.js`: offline copy. Add new files to its list and raise the cache number.
- Saved data is under `running-plan-v1` in local storage. Older saves load without conversion.

## Tested

- 10 engine tests.
- A scripted Chromium walkthrough at phone size: setup, feedback, missed runs, pain, beginner setup, editing a plan, dark mode.

## Not tested

- **Sending to Garmin** through Intervals.icu. It needs a real API key. Beginner workouts use a new format with no pace targets, so check one on the watch first.
- Safari and a real iPhone.
- Backup and restore between the old and new versions.
- The coaching rules (how far to ease back, how fast beginners build) come from general training principles. No coach has reviewed them.
