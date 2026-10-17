import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameApi } from '../dist/api.js';
import { pollCommands } from '../dist/poll.js';
import { Relay } from '../dist/relay.js';

const command = (id, camera) => ({ id, camera, expiresAt: new Date(Date.now() + 25_000).toISOString() });

test('polling stays free during sessions and dispatches switches every two seconds', { timeout: 5000 }, async () => {
  const abort = new AbortController(), times = [], runs = [];
  const relay = new Relay({ serial: 'test' }, {}, {}, async (_kind, signal, request) => {
    runs.push(request.id);
    await new Promise((resolve) => {
      if (signal.aborted) resolve(); else signal.addEventListener('abort', resolve, { once: true });
    });
  });
  const requests = [command('top', 'top'), command('bottom', 'bottom')];
  try {
    await pollCommands({
      async pollCommand(signal) {
        assert.equal(signal.aborted, false); times.push(Date.now()); return requests[times.length - 1];
      },
    }, {
      request(request) { const accepted = relay.request(request); if (times.length === 2) abort.abort(); return accepted; },
    }, abort.signal);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(runs, ['top', 'bottom']); assert.equal(times.length, 2);
    assert.ok(times[1] - times[0] >= 1950); assert.ok(times[1] - times[0] < 3000);
  } finally { abort.abort(); await relay.shutdown(); }
});

test('polling recovers from a failed request without overlapping requests', { timeout: 5000 }, async () => {
  const abort = new AbortController();
  let calls = 0, busy = false;
  const requests = [];
  await pollCommands({
    async pollCommand() {
      assert.equal(busy, false); busy = true; calls++; busy = false;
      if (calls === 1) throw new Error('private network detail');
      return command('retry', 'bottom');
    },
  }, { request(value) { requests.push(value.id); abort.abort(); return true; } }, abort.signal);
  assert.equal(calls, 2); assert.deepEqual(requests, ['retry']);
});

test('shutdown aborts an in-flight safe API poll, including uncooperative transports', async () => {
  const abort = new AbortController();
  let fetchSignal;
  const api = new FrameApi({ frameUrl: 'https://frame.example', frameEmail: 'bridge', framePassword: 'test' },
    async (_url, init) => { fetchSignal = init.signal; return new Promise(() => {}); });
  const polling = pollCommands(api, { request() { assert.fail('must not dispatch on shutdown'); } }, abort.signal);
  const started = Date.now(); abort.abort(); await polling;
  assert.equal(fetchSignal.aborted, true); assert.ok(Date.now() - started < 250);
});

test('shutdown cancels the between-poll wait and ignores a response that arrives after abort', async () => {
  for (const late of [false, true]) {
    const abort = new AbortController();
    let calls = 0, resolve;
    const ready = new Promise((done) => { resolve = done; });
    const polling = pollCommands({
      async pollCommand() { calls++; if (late) await ready; return late ? command('late', 'top') : null; },
    }, { request() { assert.fail('late response must not dispatch'); } }, abort.signal);
    await new Promise((done) => setImmediate(done));
    const started = Date.now(); abort.abort(); resolve(); await polling;
    assert.ok(Date.now() - started < 250); assert.equal(calls, 1);
  }
});

test('a hanging poll is bounded and a later cycle recovers without dispatching its late response', { timeout: 5000 }, async () => {
  const abort = new AbortController(), dispatched = [], times = [];
  let resolveLate, oldSignal;
  const late = new Promise((resolve) => { resolveLate = resolve; });
  const api = new FrameApi({ frameUrl: 'https://frame.example', frameEmail: 'bridge', framePassword: 'test' },
    async (url, init) => {
      if (url.endsWith('/auth-with-password')) return Response.json({ token: 'token' });
      times.push(Date.now());
      if (times.length === 1) { oldSignal = init.signal; return late; }
      return Response.json({ command: command('fresh', 'bottom') });
    });
  const started = Date.now();
  await pollCommands(api, {
    request(value) { dispatched.push(value.id); abort.abort(); return true; },
  }, abort.signal);
  resolveLate(Response.json({ command: command('late', 'top') }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(dispatched, ['fresh']); assert.equal(times.length, 2); assert.equal(oldSignal.aborted, true);
  assert.ok(times[1] - started >= 1950); assert.ok(times[1] - started < 3000);
});

test('terminal relay cleanup failure closes polling immediately while remaining cleanup completes', { timeout: 5000 }, async () => {
  const abort = new AbortController();
  let polls = 0, closes = 0, finishRemote, closing;
  const remoteCleanup = new Promise((resolve) => { finishRemote = resolve; });
  const api = {
    async pollCommand() { polls++; return command('cleanup-failure', 'top'); },
    async createEvent() { return { id: 'event', expiresAt: new Date(Date.now() + 60_000).toISOString() }; },
    async upload() { assert.fail('startup failed'); }, async stop() { await remoteCleanup; },
  };
  const relay = new Relay({ serial: 'test' }, {
    async open() { throw new Error('fixture start failure'); }, async stop() { throw new Error('fixture stop failure'); },
  }, api, undefined, () => {
    closes++; abort.abort(); closing = relay.shutdown();
  });
  try {
    await pollCommands(api, relay, abort.signal);
    assert.equal(closes, 1); assert.equal(polls, 1);
    assert.equal(relay.request(command('replacement', 'bottom')), false);
    let closed = false; closing.then(() => { closed = true; });
    await new Promise((resolve) => setTimeout(resolve, 2100));
    assert.equal(polls, 1); assert.equal(closed, false);
    finishRemote(); await closing; assert.equal(closes, 1); assert.equal(await relay.idle(), false);
  } finally { abort.abort(); finishRemote(); await relay.shutdown(); }
});
