import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { Relay } from '../dist/relay.js';
import { EufyDriver } from '../dist/sdk.js';
import { deadlineSignal, RelayError } from '../dist/core.js';

const config = { serial: 'configured', ffmpeg: 'ffmpeg', tempDir: 'unused' };
const noopDriver = { async open() { throw new Error('not called'); }, async stop() {} };
const noopApi = { async createEvent() { throw new Error('not called'); }, async upload() {}, async stop() {} };

test('only true configured signals open a session; ring/person overlaps and false resets do not interrupt it', async () => {
  let release, runs = 0, signal;
  const gate = new Promise((resolve) => { release = resolve; });
  const relay = new Relay(config, noopDriver, noopApi, async (_kind, abort) => { runs++; signal = abort; await gate; });
  assert.equal(relay.signal('other', true, 'ring'), false);
  assert.equal(relay.signal('configured', false, 'ring'), false);
  assert.equal(relay.signal('configured', true, 'ring'), true);
  assert.equal(relay.signal('configured', true, 'person'), false);
  await Promise.resolve();
  assert.equal(relay.signal('configured', false, 'person'), false);
  assert.equal(signal.aborted, false, 'false is not departure');
  release(); assert.equal(await relay.idle(), true); assert.equal(runs, 1);
  assert.equal(relay.signal('configured', true, 'person'), false, 'late duplicate is debounced');
});

test('returns to waiting after cleanup, and shutdown rejects further events', async () => {
  const realNow = Date.now;
  let now = realNow(), runs = 0;
  Date.now = () => now;
  try {
    const relay = new Relay(config, noopDriver, noopApi, async () => { runs++; });
    assert.equal(relay.signal('configured', true, 'person'), true); await relay.idle();
    now += 9000;
    assert.equal(relay.signal('configured', true, 'ring'), true); await relay.idle();
    assert.equal(runs, 2); await relay.shutdown(); now += 9000;
    assert.equal(relay.signal('configured', true, 'ring'), false);
  } finally { Date.now = realNow; }
});

test('startup failure still stops both ends and removes temporary video', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frame-eufy-cleanup-'));
  const stopped = [];
  try {
    const relay = new Relay({ ...config, tempDir: dir }, {
      async open() { throw new RelayError('fake_start_failure'); }, async stop() { stopped.push('eufy'); },
    }, {
      async createEvent() { return { id: 'remote', expiresAt: new Date(Date.now() + 60_000).toISOString() }; },
      async upload() { assert.fail('no segment may be uploaded'); }, async stop(id) { stopped.push(id); },
    });
    relay.signal('configured', true, 'ring'); assert.equal(await relay.idle(), false);
    assert.deepEqual(stopped.sort(), ['eufy', 'remote']); assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

class FakeSdk extends EventEmitter {
  starts = 0; stops = 0;
  setCameraMaxLivestreamDuration(seconds) { assert.equal(seconds, 45); }
  async startStationLivestream() { this.starts++; }
  async stopStationLivestream() { this.stops++; }
}
const device = (serial = 'configured') => ({ getSerial: () => serial });
const metadata = { videoCodec: 0, videoFPS: 15 };

test('SDK adapter uses actual event argument order, filters devices, and absorbs repeated start events', async () => {
  const sdk = new FakeSdk(), signals = [];
  const driver = new EufyDriver(sdk, 'configured', (...args) => signals.push(args), () => assert.fail('must not retire'));
  sdk.emit('device rings', device(), true);
  sdk.emit('device person detected', device(), true, 'private-person-name-not-forwarded');
  assert.deepEqual(signals, [['configured', true, 'ring'], ['configured', true, 'person']]);
  const pending = driver.open(deadlineSignal(Date.now() + 1000));
  const video = new Readable({ read() {} }), audio = Readable.from([Buffer.from('discard')]);
  sdk.emit('station livestream start', {}, device('other'), metadata, Readable.from([]), Readable.from([]));
  sdk.emit('station livestream start', {}, device(), metadata, video, audio);
  const source = await pending; assert.equal(source.video, video);
  sdk.emit('station livestream start', {}, device(), metadata, video, audio);
  assert.equal(video.destroyed, false); assert.equal(sdk.starts, 1);
  await driver.stop(); assert.equal(video.destroyed, true); assert.equal(sdk.stops, 1);
});

test('SDK stream timeout cleans its pending listener; late stream cannot become a session', async () => {
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    const sdk = new FakeSdk();
    const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('command resolved; only stream arrival timed out'));
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 25)), /live_startup_exceeded_15_seconds/);
    const video = new Readable({ read() {} });
    sdk.emit('station livestream start', {}, device(), metadata, video, Readable.from([]));
    await Promise.resolve(); assert.equal(video.destroyed, true); assert.equal(sdk.stops, 1);
  } finally { clearTimeout(keepAlive); }
});

test('an uncancellable SDK command timeout retires the driver instead of allowing reuse', async () => {
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    const sdk = new FakeSdk(); sdk.startStationLivestream = () => new Promise(() => {});
    let retired = 0;
    const driver = new EufyDriver(sdk, 'configured', () => {}, () => { retired++; });
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 25)), /sdk_command_timeout_restart_required|live_startup_exceeded_15_seconds/);
    await Promise.resolve();
    assert.equal(retired, 1);
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_retired_restart_required/);
    await driver.stop();
  } finally { clearTimeout(keepAlive); }
});
