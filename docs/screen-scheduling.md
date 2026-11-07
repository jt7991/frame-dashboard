# Screen scheduling

Each color surface has an optional **Schedule** tab. It combines a default rotation with weekly time blocks. This extends the existing surface, rather than switching between separate dashboards.

For example:

| Hours | Screens |
| --- | --- |
| 5–6 AM | Hold Photo clock |
| 6–9 AM | Hold Forecast |
| All other hours | Cycle Photo clock, Forecast and Calendar |

Choose Dashboard, Photo clock, Forecast or Calendar in any order. A single selected screen stays on; multiple screens cycle at the chosen interval (15 seconds to one hour). Each block can also have its own set and order of screens, using the same interval. Calendar and weather retain their normal empty/setup states until configured in Layout and Integrations.

Blocks repeat on selected days, with shortcuts for every day, weekdays and weekends. Start times are inclusive and end times exclusive, so a 5–6 block can touch a 6–9 block. An end earlier than the start crosses midnight; selected weekdays identify the day the block starts. Equal start/end times are rejected: use the default rotation for an all-day screen. Overlaps, including across Sunday/Monday and midnight, are rejected instead of relying on hidden priority rules. At most 32 blocks are allowed.

The schedule preview timeline and day/time controls preview the selected rotation. Scheduling uses the shared clock's timezone. With an empty timezone, each paired display uses its local timezone, and the editor explicitly identifies the browser's timezone used for preview. DST follows local civil time: a repeated hour repeats the same rule and a skipped hour never runs. Legacy or unsupported clock timezones use the clock's existing local fallback.

Save draft preserves the schedule without changing devices. Publish applies it through the existing authenticated publication. Pausing retains the rules and returns to the layout/rotation selected in Layout after publishing. A surface without a schedule retains its previous behavior. E-ink panels keep their existing grid; converting to e-ink removes scheduling with the other photo-screen settings after the existing conversion confirmation.

The frame evaluates the published rules locally once per second, including when its network connection is down. A block starts at its first screen and immediately hands back to the default rotation when it ends. Rotation starts again at its first screen after a reload or a change of block. Manual weather navigation temporarily pauses rotation, then returns to the prior screen; shared background slideshows continue across photo-screen changes.

## Reference and implementation

Inspired by [TRMNL's playlist scheduling](https://help.trmnl.com/en/articles/17434699-playlists), reviewed November 6, 2026: day/hour eligibility, priority during scheduled windows, and a schedule preview preview. Frame makes that priority explicit through non-overlapping blocks and always provides a fallback rotation.

- `src/lib/schedule.ts`: weekly rule resolution, timezone conversion, conflict checks and timeline.
- `src/lib/ScheduleSettings.svelte`: schedule editing and preview; `ScreenPicker.svelte`: ordered screen selection.
- `src/lib/Surface.svelte`: published and saved-draft playback; editor canvas continues to show the screen being customized.
- `pb_hooks/lib/schedule.js`: bounded schema and overlap validation at publication. Layout JSON stores scheduling, so no database migration is needed.
- `tests/schedule*.test.mjs`: boundaries, overnight/week rollover, DST, legacy behavior, invalid input, real PocketBase publication validation and draft isolation.

Hardware playback on the physical Android frame still needs verification before rollout.
