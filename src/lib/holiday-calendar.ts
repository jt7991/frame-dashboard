import { holidayTheme, type Holiday, type HolidayId } from './holidays.ts';

// Only completed themes participate. Veterans Day must not mask Thanksgiving
// in November when it has no developed display theme or effects.
function occasions(year: number): { id: HolidayId; date: number }[] {
  const nthWeekday = (month: number, weekday: number, nth: number) =>
    1 + (weekday - new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 7) % 7 + (nth - 1) * 7;
  const dates: [HolidayId, number, number][] = [
    ['halloween', 10, 31],
    ['thanksgiving', 11, nthWeekday(11, 4, 4)], ['christmas', 12, 25],
  ];
  return dates.map(([id, month, day]) => ({ id, date: Date.UTC(year, month - 1, day) }));
}

export function automaticHoliday(now: Date): Holiday | undefined {
  if (!Number.isFinite(now.getTime())) return undefined;
  // Compare civil dates, not elapsed hours, so DST cannot shift the 30-day boundary.
  // Device-local dates are shared by every widget, independent of clock timezone.
  const year = now.getFullYear();
  const today = Date.UTC(year, now.getMonth(), now.getDate());
  const next = [...occasions(year), ...occasions(year + 1)]
    .filter(occasion => occasion.date >= today && occasion.date <= today + 30 * 86400000)
    .sort((a, b) => a.date - b.date)[0];
  return holidayTheme(next?.id);
}

export function resolveHoliday(selection: unknown, now: Date): Holiday | undefined {
  return selection === 'auto' ? automaticHoliday(now) : holidayTheme(selection);
}
