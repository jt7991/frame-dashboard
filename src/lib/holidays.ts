// Only completed display themes are selectable or eligible for Automatic.
export const holidays = [
  { id:'halloween', name:'Halloween', description:'Moonlight, slate and plum with cinematic photo surrounds.', surface:'#3c4b53', foreground:'#f4f5ee', accent:'#cfdbdb', soft:'#613d52', motif:'pumpkin' },
  { id:'christmas', name:'Christmas', description:'Festive red, evergreen and gold with photographic Christmas settings.', surface:'#2d5945', foreground:'#fff0dd', accent:'#edc981', soft:'#245344', motif:'tree' },
  { id:'thanksgiving', name:'Thanksgiving', description:'Harvest paper and copper oak leaves.', surface:'#f5e8cf', foreground:'#573820', accent:'#925027', soft:'#e8d4b2', motif:'leaf' },
] as const;
export type Holiday = typeof holidays[number];
export type HolidayId = Holiday['id'];
export function holidayTheme(id: unknown): Holiday | undefined { return holidays.find(holiday => holiday.id === id); }
export function holidayStyle(holiday: Holiday | undefined): string | undefined {
  if (!holiday) return undefined;
  return `--screen-fg:${holiday.foreground};--screen-muted:${holiday.foreground};--screen-surface:${holiday.surface};--screen-accent:${holiday.accent};--screen-soft:${holiday.soft};--screen-note:${holiday.surface};--screen-weather:${holiday.surface}`;
}
// Photo views keep white distance-reading type, even for light seasonal palettes.
export function horizonSeasonStyle(holiday: Holiday | undefined): string | undefined {
  if (!holiday) return undefined;
  const shade = [1,3,5].map((offset,index)=>Math.round(parseInt(holiday.surface.slice(offset,offset+2),16)*.35+[9,22,31][index]*.65));
  return `--horizon-bg:${holiday.surface};--horizon-shade:${shade.join(',')}`;
}
export const motifs: Record<Holiday['motif'], string> = {
  pumpkin:'M31 18q-3-8 4-12 M32 20C8 8 2 49 20 54q12 5 24 0C62 49 56 8 32 20Z M25 22q-10 16 0 29 M39 22q10 16 0 29 M20 33l5-5 4 6 M36 34l4-6 5 5 M24 42q8 9 16 0',
  tree:'M32 7 17 26h8L12 41h12L15 52h34l-9-11h12L39 26h8Z M32 52v8 M27 13h10',
  leaf:'M12 58 45 16 M22 48C-1 40 16 36 11 27q15 4 10-12 12 7 16-9 4 12 16 7-9 12 2 18-15 0-8 12-13-5-13 9Z',
};
