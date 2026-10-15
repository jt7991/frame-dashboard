import { holidayTheme, type Holiday, type HolidayId } from './holidays.ts';

// US-oriented Gregorian calendar. Cultural/religious dates not represented here
// and personal celebrations remain manually selectable; never guess their dates.
function occasions(year: number): { id: HolidayId; date: number }[] {
  const nthWeekday = (month: number, weekday: number, nth: number) =>
    1 + (weekday - new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 7) % 7 + (nth - 1) * 7;
  // Gregorian Easter (Meeus/Jones/Butcher).
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451), base = h + l - 7 * m + 114;
  const dates: [HolidayId, number, number][] = [
    ['new-year', 1, 1], ['valentine', 2, 14], ['st-patrick', 3, 17],
    ['easter', Math.floor(base / 31), base % 31 + 1], ['earth-day', 4, 22],
    ['mothers-day', 5, nthWeekday(5, 0, 2)],
    ['memorial-us', 5, 31 - (new Date(Date.UTC(year, 4, 31)).getUTCDay() + 6) % 7],
    ['juneteenth', 6, 19], ['fathers-day', 6, nthWeekday(6, 0, 3)],
    ['independence-us', 7, 4], ['labor-us', 9, nthWeekday(9, 1, 1)],
    ['halloween', 10, 31], ['veterans-us', 11, 11],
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
