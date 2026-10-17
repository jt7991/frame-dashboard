// Opt-in celebration artwork and palettes; automatic date rules live in holiday-calendar.ts.
export const holidays = [
  { id:'halloween', name:'Halloween', description:'Moonlight, slate and plum with cinematic photo surrounds.', surface:'#3c4b53', foreground:'#f4f5ee', accent:'#cfdbdb', soft:'#613d52', motif:'pumpkin' },
  { id:'christmas', name:'Christmas', description:'Festive red, evergreen and gold with photographic Christmas settings.', surface:'#2d5945', foreground:'#fff0dd', accent:'#edc981', soft:'#245344', motif:'tree' },
  { id:'new-year', name:'New Year', description:'Midnight blue and celebratory gold starbursts.', surface:'#19283e', foreground:'#fff5de', accent:'#f1ca75', soft:'#2b3c54', motif:'spark' },
  { id:'valentine', name:'Valentine’s Day', description:'Rose paper with deep berry hearts.', surface:'#fce8ed', foreground:'#592539', accent:'#a32b54', soft:'#f4ced9', motif:'heart' },
  { id:'lunar-new-year', name:'Lunar New Year', description:'Vermilion lanterns and warm gold.', surface:'#762b2c', foreground:'#fff2d3', accent:'#f2cf7d', soft:'#903c38', motif:'lantern' },
  { id:'st-patrick', name:'St. Patrick’s Day', description:'Clover leaves on fresh green linen.', surface:'#e3efdc', foreground:'#22492f', accent:'#326a36', soft:'#cbdfbf', motif:'clover' },
  { id:'easter', name:'Easter', description:'Lilac, spring pastels, and patterned eggs.', surface:'#eee8f8', foreground:'#48335d', accent:'#755097', soft:'#ded2ee', motif:'egg' },
  { id:'passover', name:'Passover', description:'Blue and ivory with an olive branch.', surface:'#e7eff8', foreground:'#263d60', accent:'#3d6394', soft:'#d2e0f1', motif:'branch' },
  { id:'ramadan', name:'Ramadan', description:'A quiet indigo evening with crescent and stars.', surface:'#272747', foreground:'#f9f0d8', accent:'#e6c47d', soft:'#393958', motif:'moon' },
  { id:'eid', name:'Eid', description:'Jade and gold under a crescent moon.', surface:'#174840', foreground:'#fff3da', accent:'#f2ce83', soft:'#2a5d51', motif:'moon' },
  { id:'holi', name:'Holi', description:'Festive fuchsia and colorful petals.', surface:'#f9e3f0', foreground:'#622447', accent:'#a32b72', soft:'#efc5e0', motif:'flower' },
  { id:'diwali', name:'Diwali', description:'Saffron lamplight on a rich plum evening.', surface:'#45253f', foreground:'#fff0d5', accent:'#ffc66e', soft:'#603450', motif:'lamp' },
  { id:'hanukkah', name:'Hanukkah', description:'Winter blue, silver, and nine lights.', surface:'#203c64', foreground:'#f2f6ff', accent:'#b9d9ff', soft:'#31527f', motif:'menorah' },
  { id:'thanksgiving', name:'Thanksgiving', description:'Harvest paper and copper oak leaves.', surface:'#f5e8cf', foreground:'#573820', accent:'#925027', soft:'#e8d4b2', motif:'leaf' },
  { id:'independence-us', name:'Independence Day (US)', description:'Navy, ivory, and red celebration ribbons.', surface:'#f5eee5', foreground:'#243d61', accent:'#a33c3e', soft:'#e7dbd0', motif:'spark' },
  { id:'memorial-us', name:'Memorial Day (US)', description:'Quiet navy and a remembrance branch.', surface:'#e8edf3', foreground:'#283e59', accent:'#576b89', soft:'#d3dde9', motif:'branch' },
  { id:'veterans-us', name:'Veterans Day (US)', description:'A restrained field of blue and silver stars.', surface:'#2b3b50', foreground:'#f1f3f6', accent:'#ccd7e6', soft:'#3c5069', motif:'star' },
  { id:'labor-us', name:'Labor Day (US)', description:'Denim blue and warm celebratory accents.', surface:'#e3edf3', foreground:'#294356', accent:'#43657f', soft:'#cbdde8', motif:'spark' },
  { id:'juneteenth', name:'Juneteenth', description:'A bright freedom star on deep blue.', surface:'#203e60', foreground:'#fff4e5', accent:'#ffb4a5', soft:'#315375', motif:'star' },
  { id:'mothers-day', name:'Mother’s Day', description:'Soft blush paper with flowering stems.', surface:'#fae9e4', foreground:'#613c3c', accent:'#a14e62', soft:'#efd4cf', motif:'flower' },
  { id:'fathers-day', name:'Father’s Day', description:'Coastal blue and a warm sunburst.', surface:'#e3edf0', foreground:'#294752', accent:'#376d7b', soft:'#c8dce2', motif:'sun' },
  { id:'earth-day', name:'Earth Day', description:'Fresh sage and a growing botanical branch.', surface:'#e7edda', foreground:'#344b29', accent:'#547333', soft:'#d3dfbf', motif:'branch' },
  { id:'pride', name:'Pride', description:'A joyful rainbow on clear sky blue.', surface:'#eaf1fa', foreground:'#303e5b', accent:'#775095', soft:'#d9e5f5', motif:'rainbow' },
  { id:'birthday', name:'Birthday', description:'Buttercream, berry, and birthday candles.', surface:'#fff0d9', foreground:'#60402c', accent:'#a34463', soft:'#f4dfbd', motif:'cake' },
  { id:'anniversary', name:'Anniversary', description:'Warm champagne and a pair of hearts.', surface:'#f4e9dc', foreground:'#573d33', accent:'#925444', soft:'#e5d1bf', motif:'heart' },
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
  spark:'M32 5v13 M32 46v13 M5 32h13 M46 32h13 M12 12l10 10 M42 42l10 10 M12 52l10-10 M42 22l10-10 M32 25l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z',
  heart:'M32 53 10 32C-4 11 22 1 32 20 42 1 68 11 54 32Z',
  lantern:'M32 3v9 M22 12h20 M22 52h20 M32 52v10 M17 17q-12 16 0 30h30q12-14 0-30Z M27 17q-6 15 0 30 M37 17q6 15 0 30 M17 23h30 M17 41h30',
  clover:'M32 33C5 39 2 15 17 16 10-1 37 3 32 28 37 3 64 9 49 22 67 26 54 47 35 35 M32 35q4 17-9 23',
  egg:'M32 6C19 6 9 30 9 41c0 24 46 24 46 0C55 30 45 6 32 6Z M14 26l9 5 9-5 9 5 9-5 M10 42h44 M20 49h1 M32 49h1 M44 49h1',
  branch:'M13 57 49 9 M24 42C5 42 8 25 24 34 M33 30C15 28 23 11 35 23 M28 38C47 47 56 29 36 28 M40 21C56 24 61 6 49 9',
  moon:'M41 8A24 24 0 1 0 55 44 25 25 0 0 1 41 8Z M49 8l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z',
  flower:'M32 37C7 50 1 26 22 25 4 7 28 0 32 19 39-1 61 12 43 25 65 28 54 51 35 37Z M28 27a6 6 0 1 0 12 0 6 6 0 1 0-12 0 M32 40v21 M32 53q-17-14-18-3 9 9 18 3',
  lamp:'M9 35h46q-3 23-23 23T9 35Z M32 30C15 25 31 7 32 4c1 10 19 22 0 26Z M15 42h34 M22 49h20',
  menorah:'M8 24v7q0 17 24 17t24-17v-7 M14 24v7q0 12 18 12t18-12v-7 M20 24v7q0 7 12 7t12-7v-7 M26 24v7h12v-7 M32 14v44 M20 58h24 M8 17v2 M14 17v2 M20 17v2 M26 17v2 M32 7v2 M38 17v2 M44 17v2 M50 17v2 M56 17v2',
  leaf:'M12 58 45 16 M22 48C-1 40 16 36 11 27q15 4 10-12 12 7 16-9 4 12 16 7-9 12 2 18-15 0-8 12-13-5-13 9Z',
  star:'M32 5 40 23 60 25 45 39 49 59 32 49 15 59 19 39 4 25 24 23Z',
  sun:'M32 17a15 15 0 1 0 0 30 15 15 0 1 0 0-30 M32 3v7 M32 54v7 M3 32h7 M54 32h7 M11 11l5 5 M48 48l5 5 M11 53l5-5 M48 16l5-5',
  rainbow:'M5 53V34a27 27 0 0 1 54 0v19 M12 53V34a20 20 0 0 1 40 0v19 M19 53V34a13 13 0 0 1 26 0v19 M26 53V34a6 6 0 0 1 12 0v19',
  cake:'M10 33h44v24H10Z M10 41q5 8 11 0 6 8 11 0 6 8 11 0 6 8 11 0 M20 33V22 M32 33V22 M44 33V22 M20 16v-5 M32 16V8 M44 16v-5 M5 57h54',
};
