# Screen scheduling

**Layout** edits named widget layouts. Photo clock, Forecast, and Calendar are presets: adding one creates a normal layout made of widgets, and an older saved photo screen becomes that layout without dropping its settings. The display keeps the current photo rendering until those widgets are edited. A new or copied screen starts **Off schedule**. Use **Add to schedule** below the preview to append it to the default rule or an enabled time block. The list below the preview shows what the published schedule calls for at the indicated time. It does not track individual devices. Open **Schedule** to change timing, reorder screens or preview the draft. Deleting a layout removes it from the schedule.

Each color surface has a default rule and an ordered list of time-window rules. Every rule selects one or more screens in order. One screen stays on. Multiple screens loop at that rule's interval, from 15 to 3600 whole seconds. Use **Earlier** and **Later** to change the numbered playback order. Invalid entries and overlaps appear beside the controls and pause the draft preview. If a rule goes back to one screen, an invalid interval returns to its last valid value or 60 seconds. Photo slideshow timing remains independent of screen changes.

For example:

| Hours | Screens | Loop interval |
| --- | --- | --- |
| Weekdays, 9 AM-5 PM | Dashboard, Photo clock, Forecast, Calendar | 25 seconds |
| Weekdays, 6-7 PM | Calendar | Hold |
| All other times | Photo clock, Forecast | 90 seconds |

Windows repeat on selected days, with every-day, weekday and weekend shortcuts. Starts are inclusive and ends exclusive, so adjacent windows can touch. An end before its start crosses midnight; selected days identify the starting day. Equal start/end times are rejected; use the default rule for all-day playback. Overlapping windows are rejected, including across midnight and the weekly boundary. There is no implicit priority to resolve when publishing. At most 32 windows are allowed. **Use time blocks** can pause the windows while keeping them; the default rule then plays all day.

The preview uses the shared clock's timezone, or the browser's local timezone when no zone is set. Each display uses its local zone in that case. DST follows civil time: repeated hours repeat the same rule, and skipped hours do not run.

The display evaluates the schedule locally every second, even offline. A window starts at its first screen and returns to the default at its end. A rule change or reload restarts its loop. Manual forecast navigation temporarily pauses the loop; photo backgrounds continue across photo-screen switches.

Save draft keeps edits private; Publish applies the existing authenticated publication. Calendar and weather retain their setup/empty states. E-ink keeps its existing grid and has no screen schedule.

## Migration and compatibility

`1794250000_unified_schedule.js` converts drafts and publications independently in one transaction, in batches of 200:

- Standalone rotation becomes the default rule with the same screens, order, starting screen and interval. A static layout becomes a single-screen default.
- An active existing schedule keeps its default screens, timing and windows; each window inherits the previous shared interval.
- A paused existing schedule keeps its windows paused, with their original intervals. Its default becomes the layout/rotation actually playing before migration, so playback remains unchanged.
- Old rotation fields are removed. Version 2 marks converted schedules; rerunning does not overwrite later edits.
- Publications increment their revision so connected displays refresh. Draft content is never copied into a publication. Photo references, pairing, screen appearance and publication timestamps are preserved. E-ink records are untouched.

Old cached publications pass through the same compatibility conversion in memory and use the single Schedule player. Only migration code and the legacy reader understand the retired rotation fields; there is no second rotation timer. A later save writes the converted draft. Migration rollback retains converted data rather than dropping rules or subsequent edits; deploy matching backend and frontend code together.

Implementation: `src/lib/schedule.ts`, `ScheduleSettings.svelte`, `Surface.svelte`, and `pb_hooks/lib/schedule.js`. Tests cover civil time, window boundaries, overnight/week rollover, overlap rejection, independent intervals, legacy conversion parity/idempotence, actual PocketBase migration and browser playback at the boundaries.

Physical Android frame playback still needs hardware verification.
