import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const require = createRequire(import.meta.url);
const hook = readFileSync(new URL('../pb_hooks/calendar.pb.js', import.meta.url), 'utf8');
const publishedCalendars = require('../pb_hooks/lib/published-calendars.js');
const {configured} = require('../pb_hooks/lib/calendar.js');
const settings = (...ids) => ({
  calendarView: 'week', timezone: 'UTC', calendars: ids.map(id => ({id, color: '#8465b0'})),
});
const widget = (id, value = settings(id)) => ({id, type: 'calendar', settings: value});
const publication = (dashboard, owner, layout) => ({
  getString: key => ({dashboard, owner, layout: JSON.stringify(layout)})[key],
});

function harness(publications, {failRefresh} = {}) {
  const routes = new Map(), jobs = new Map(), calls = [], pages = [];
  class NotFoundError extends Error {}
  const app = {
    findFirstRecordByFilter(collection, filter, params) {
      assert.equal(collection, 'publications');
      assert.equal(filter, 'dashboard = {:dashboard} && owner = {:owner}');
      const record = publications.find(row => row.getString('dashboard') === params.dashboard && row.getString('owner') === params.owner);
      if (!record) throw new NotFoundError('No publication');
      return record;
    },
    findRecordsByFilter(collection, filter, sort, limit, offset) {
      assert.deepEqual([collection, filter, sort, limit], ['publications', '', 'id', 100]);
      pages.push(offset);
      return publications.slice(offset, offset + limit);
    },
  };
  const calendar = {
    configured,
    read(_app, owner, value) { return {owner, value}; },
    refresh(_app, owner, value) {
      calls.push({owner, value});
      if (value.calendars[0].id === failRefresh) throw new Error('Refresh failed');
    },
  };
  runInNewContext(hook, {
    __hooks: '../pb_hooks',
    require: path => path.endsWith('/calendar.js') ? calendar : publishedCalendars,
    JSON,
    $app: app,
    $apis: {requireAuth: collection => collection},
    NotFoundError,
    routerAdd: (method, path, fn, auth) => routes.set(`${method} ${path}`, {fn, auth}),
    cronAdd: (name, _schedule, fn) => jobs.set(name, fn),
  });
  return {
    calls, pages, NotFoundError,
    tick: jobs.get('calendar-refresh'),
    read(id, {dashboard = 'screen', owner = 'owner', preset = false} = {}) {
      const {fn, auth} = routes.get(preset ? 'GET /api/frame/preset-calendar' : 'GET /api/frame/calendar/{widget}');
      assert.equal(auth, 'devices');
      const headers = new Map();
      return fn({
        app,
        auth: {getString: key => ({dashboard, owner})[key]},
        request: {pathValue: key => key === 'widget' ? id : undefined},
        response: {header: () => headers},
        json(status, result) {
          assert.equal(status, 200);
          assert.equal(headers.get('Cache-Control'), 'private, no-store');
          return result;
        },
      });
    },
  };
}

test('device calendar reads use published widget IDs and settings for the paired dashboard and owner', () => {
  const original = widget('calendar-calendar', settings('original-widget'));
  const canonical = settings('canonical-preset');
  const copy = settings('copy-preset');
  const h = harness([
    publication('screen', 'owner', {
      widgets: [original, widget('legacy')],
      presets: {calendar: {calendar: canonical}},
      boards: [
        {id: 'calendar', face: 'calendar', preset: {calendar: settings('stale-preset')}, widgets: [original]},
        {id: 'calendar-copy', face: 'calendar', preset: {calendar: copy}, widgets: [widget('copy-widget')]},
        {id: 'copy-without-preset', face: 'calendar', widgets: [widget('fallback')]},
        {id: 'custom-layout', widgets: [widget('custom')]},
      ],
    }),
    publication('legacy-screen', 'owner', {
      widgets: [widget('legacy-only')],
      boards: [{id: 'calendar', face: 'calendar', preset: {calendar: settings('stale-preset')}, widgets: [original]}],
    }),
    publication('other-screen', 'owner', {widgets: [widget('other-dashboard')]}),
    publication('screen', 'other-owner', {widgets: [widget('other-owner'), widget('copy-widget', settings('private'))]}),
  ]);

  assert.deepEqual(h.read(original.id), {owner: 'owner', value: canonical});
  assert.deepEqual(h.read('copy-widget'), {owner: 'owner', value: copy});
  for (const id of ['legacy', 'custom', 'fallback']) assert.deepEqual(h.read(id).value, settings(id));
  assert.deepEqual(h.read(original.id, {dashboard: 'legacy-screen'}).value, original.settings);
  assert.deepEqual(h.read('legacy-only', {dashboard: 'legacy-screen'}).value, settings('legacy-only'));
  assert.deepEqual(h.read(undefined, {preset: true}).value, canonical);
  for (const id of ['other-dashboard', 'other-owner', 'draft-only']) assert.throws(() => h.read(id), h.NotFoundError);
  assert.throws(() => h.read('copy-widget', {owner: 'unpaired-owner'}), h.NotFoundError);
  assert.throws(() => h.read(undefined, {dashboard: 'legacy-screen', preset: true}), h.NotFoundError);
});

test('cron deduplicates published calendar snapshots across boards and pages within each owner', () => {
  const shared = settings('a', 'b');
  const reordered = {
    ...settings('b', 'a'), calendarView: 'day',
    calendars: [{id: 'b', color: '#000000'}, {id: 'a', color: '#ffffff'}],
  };
  const explicitAccount = {...settings('a', 'b'), calendars: [
    {id: 'a', color: '#8465b0', connection: '123456789abcdef'}, shared.calendars[1],
  ]};
  const newTimezone = {...shared, timezone: 'America/New_York'};
  const legacyPreset = settings('legacy-preset');
  const original = widget('calendar-calendar', settings('stale-widget'));
  const h = harness([
    {getString: () => '{broken'},
    publication('screen', 'owner', {
      widgets: [original, widget('legacy')],
      presets: {calendar: {calendar: shared}},
      boards: [
        {id: 'calendar', face: 'calendar', widgets: [original]},
        {id: 'same-selection', face: 'calendar', preset: {calendar: reordered}, widgets: [widget('ignored')]},
        {id: 'unique-copy', face: 'calendar', preset: {calendar: settings('copy')}, widgets: [widget('ignored-copy')]},
        {id: 'custom', widgets: [widget('account', explicitAccount), widget('timezone', newTimezone)]},
      ],
    }),
    ...Array.from({length: 98}, (_, index) => publication(`filler-${index}`, 'owner', {widgets: []})),
    publication('duplicate-screen', 'owner', {widgets: [widget('duplicate', reordered)]}),
    publication('other-screen', 'other', {widgets: [widget('other', shared)], presets: {calendar: {calendar: legacyPreset}}}),
  ], {failRefresh: 'copy'});

  const expected = [
    {owner: 'owner', value: shared},
    {owner: 'owner', value: settings('copy')},
    {owner: 'owner', value: explicitAccount},
    {owner: 'owner', value: newTimezone},
    {owner: 'owner', value: settings('legacy')},
    {owner: 'other', value: shared},
    {owner: 'other', value: legacyPreset},
  ];
  h.tick();
  assert.deepEqual(h.pages, [0, 100]);
  assert.deepEqual(h.calls, expected);
  h.tick();
  assert.deepEqual(h.calls, [...expected, ...expected]);
});
