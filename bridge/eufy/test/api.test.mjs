import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { FrameApi } from '../dist/api.js';
import { deadlineSignal } from '../dist/core.js';

const config = { frameUrl: 'https://frame.example.com', frameEmail: 'dedicated@bridges.invalid', framePassword: 'test-bridge-only' };
const event = () => ({ eventId: randomUUID(), kind: 'ring', occurredAt: new Date().toISOString() });
const remote = () => ({ id: 'testevent12345', expiresAt: new Date(Date.now() + 60_000).toISOString() });
const json = (value, status = 200) => Response.json(value, { status });

test('401 refreshes the dedicated bridge token once, with the exact same event UUID and payload', async () => {
  const attempts = [], authentications = [];
  const api = new FrameApi(config, async (url, init) => {
    assert.equal(init.redirect, 'error');
    if (url.endsWith('/auth-with-password')) {
      authentications.push(JSON.parse(init.body)); return json({ token: `token-${authentications.length}` });
    }
    attempts.push({ payload: JSON.parse(init.body), authorization: init.headers.Authorization });
    return attempts.length === 1 ? json({}, 401) : json(remote());
  });
  const payload = event();
  await api.createEvent(payload, deadlineSignal(Date.now() + 3000));
  assert.deepEqual(authentications, [{ identity: config.frameEmail, password: config.framePassword }, { identity: config.frameEmail, password: config.framePassword }]);
  assert.deepEqual(attempts.map((attempt) => attempt.payload), [payload, payload]);
  assert.deepEqual(attempts.map((attempt) => attempt.authorization), ['Bearer token-1', 'Bearer token-2']);
});

test('persistent unauthorized responses stop after one refresh', async () => {
  let auth = 0, calls = 0;
  const api = new FrameApi(config, async (url) => {
    if (url.endsWith('/auth-with-password')) { auth++; return json({ token: `token-${auth}` }); }
    calls++; return json({ message: 'secret-body-is-never-reported' }, 401);
  });
  await assert.rejects(api.createEvent(event(), deadlineSignal(Date.now() + 3000)), /^Error: frame_HTTP_401$/);
  assert.equal(auth, 2); assert.equal(calls, 2);
});

test('event creation reuses its UUID after an ambiguous network failure', async () => {
  const bodies = [];
  const api = new FrameApi(config, async (url, init) => {
    if (url.endsWith('/auth-with-password')) return json({ token: 'test-token' });
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) throw new TypeError('lost response after server accepted the event');
    return json(remote());
  });
  const payload = event(); await api.createEvent(payload, deadlineSignal(Date.now() + 3000));
  assert.deepEqual(bodies, [payload, payload]);
});

test('multipart upload retries the same sequence and bytes before the next sequence', async () => {
  const calls = [];
  const api = new FrameApi(config, async (url, init) => {
    if (url.endsWith('/auth-with-password')) return json({ token: 'test-token' });
    const body = init.body;
    assert.ok(body instanceof FormData);
    assert.equal(init.headers['Content-Type'], undefined, 'fetch sets the multipart boundary');
    calls.push({ sequence: body.get('sequence'), duration: body.get('duration'), video: new Uint8Array(await body.get('video').arrayBuffer()) });
    if (calls.length === 1) return json({}, 503);
    return json({ accepted: true });
  });
  const video = new Uint8Array([0x47, 1, 2]);
  await api.upload('id', 0, 2, video, deadlineSignal(Date.now() + 3000));
  await api.upload('id', 1, 2, video, deadlineSignal(Date.now() + 3000));
  assert.deepEqual(calls.map((call) => call.sequence), ['0', '0', '1']);
  assert.ok(calls.every((call) => call.duration === '2' && Buffer.from(call.video).equals(Buffer.from(video))));
});

test('request/body deadlines also bound an uncooperative transport; nonretryable responses abort', async () => {
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    const hanging = new FrameApi(config, async () => new Promise(() => {}));
    const started = Date.now();
    await assert.rejects(hanging.createEvent(event(), deadlineSignal(Date.now() + 40)), /frame_deadline_exceeded/);
    assert.ok(Date.now() - started < 750);
    const hangingBody = new FrameApi(config, async () => new Response(new ReadableStream({ start() {} })));
    await assert.rejects(hangingBody.createEvent(event(), deadlineSignal(Date.now() + 40)), /frame_deadline_exceeded/);
    let calls = 0;
    const rejected = new FrameApi(config, async () => { calls++; return json({}, 403); });
    await assert.rejects(rejected.createEvent(event(), deadlineSignal(Date.now() + 1000)), /frame_HTTP_403/);
    assert.equal(calls, 1);
  } finally { clearTimeout(keepAlive); }
});

test('segment bounds are enforced before network access', async () => {
  const api = new FrameApi(config, async () => { throw new Error('must not make a network request'); });
  for (const [sequence, duration, size] of [[60, 2, 1], [-1, 2, 1], [0, 0.09, 1], [0, 6.1, 1], [0, 2, 2_000_001], [0, 2, 0]]) {
    await assert.rejects(api.upload('id', sequence, duration, new Uint8Array(size), deadlineSignal(Date.now() + 1000)), /invalid_segment/);
  }
});
