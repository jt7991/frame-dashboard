import {editorLocationURL, readEditorLocation, type EditorLocation} from './editor-navigation.ts';

// Keep only a short-lived destination in this tab. Draft contents and OAuth
// credentials never travel in the return URL or this storage entry.
const key = 'frame-calendar-return';
type ReturnStore = Pick<Storage, 'setItem' | 'getItem' | 'removeItem'>;

export function calendarOutcome(url: {searchParams: Pick<URLSearchParams,'get'>}) {
  const outcome = url.searchParams.get('calendar');
  return outcome === 'connected' || outcome === 'cancelled' || outcome === 'failed' ? outcome : null;
}

export function rememberCalendarReturn(storage: ReturnStore, editor: string, route: EditorLocation) {
  const {surface,tab,view,widget} = route;
  storage.setItem(key, JSON.stringify({editor, surface, tab, view, widget, expires: Date.now()+600000}));
}

export function takeCalendarReturn(storage: ReturnStore, editor: string, url: URL) {
  const outcome = calendarOutcome(url);
  if (!outcome || url.pathname !== '/editor/integrations' || url.searchParams.has('surface')) return;
  const item = storage.getItem(key);
  if (!item) return;
  storage.removeItem(key);
  let saved;
  try { saved = JSON.parse(item); } catch { return; }
  if (!saved || saved.editor !== editor || !Number.isFinite(saved.expires) || saved.expires <= Date.now()) return;
  if (saved.tab !== 'layout' && saved.tab !== 'integrations') return;
  const target = new URL('/editor/'+saved.tab, url.href);
  for (const param of ['surface','view','widget']) {
    if (typeof saved[param] === 'string') target.searchParams.set(param,saved[param]);
  }
  const route = readEditorLocation(target);
  if (!route.surface || route.surface==='new') return;
  const location = editorLocationURL(url,route);
  location.searchParams.set('calendar',outcome);
  return location.pathname+location.search;
}
