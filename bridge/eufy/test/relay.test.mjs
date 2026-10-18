import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { CommandName, CommandType, EufySecurity } from 'eufy-security-client';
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
  streaming = false;
  connected = true;
  setCameraMaxLivestreamDuration(seconds) { assert.equal(seconds, 45); }
  async getDevice() { return { ...device(), getStationSerial: () => 'station', getChannel: () => 1 }; }
  async getStation() {
    const station = { getSerial: () => 'station', isLiveStreaming: () => this.streaming,
      isConnected: () => this.connected, close: () => {
        this.connected = false; this.streaming = false; this.emit('station close', station);
      } };
    return station;
  }
  emit(name, ...args) {
    if (args[1]?.getSerial?.() === 'configured') {
      if (name === 'station livestream start') { this.streaming = true; this.connected = true; }
      if (name === 'station livestream stop') this.streaming = false;
    }
    return super.emit(name, ...args);
  }
  async startStationLivestream() { this.starts++; }
  confirmStop(returnCode = 0) {
    this.emit('station livestream stop', {}, device());
    this.emit('station command result', { getSerial: () => 'station' },
      { command_type: CommandType.CMD_STOP_REALTIME_MEDIA, channel: 1, return_code: returnCode });
  }
  async stopStationLivestream() { this.stops++; this.confirmStop(); }
}
const device = (serial = 'configured') => ({ getSerial: () => serial });
const metadata = { videoCodec: 0, videoFPS: 15 };

test('push diagnostics expose only configured-device classification and never activate general motion', () => {
  const sdk = new FakeSdk(), signals = [];
  new EufyDriver(sdk, 'configured', (...args) => signals.push(args), () => assert.fail('must not retire'));
  const write = process.stdout.write;
  let output = '';
  process.stdout.write = (chunk) => { output += String(chunk); return true; };
  try {
    sdk.emit('push message', { device_sn: 'other', event_type: 902 });
    sdk.emit('push message', { device_sn: 'configured', event_type: 2, content: 'PRIVATE_PAYLOAD_SENTINEL', verify_code: 'PRIVATE_CODE' });
    sdk.emit('push message', { device_sn: 'configured', event_type: 'PRIVATE_TYPE' });
    sdk.emit('device motion detected', device('other'), true);
    sdk.emit('device motion detected', device(), false);
    sdk.emit('device motion detected', device(), true);
    sdk.emit('device radar motion detected', device(), true);
    assert.match(output, /push received \(event 2\)/);
    assert.match(output, /push received \(event unknown\)/);
    assert.match(output, /general motion/);
    assert.match(output, /radar motion/);
    assert.doesNotMatch(output, /902|PRIVATE_|configured|other/);
    assert.deepEqual(signals, []);
  } finally { process.stdout.write = write; }
});

test('startup diagnostics filter station/channel and never print SDK payloads; observers are removed after failure', async () => {
  const sdk = new FakeSdk(), abort = new AbortController();
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('settled start stays reusable'));
  const write = process.stdout.write;
  let output = '';
  process.stdout.write = (chunk) => { output += String(chunk); return true; };
  try {
    const opening = assert.rejects(driver.open(abort.signal), /live_startup_exceeded_15_seconds/);
    await tick();
    const station = { getSerial: () => 'station' };
    const result = { command_type: CommandType.CMD_SET_PAYLOAD, channel: 1, return_code: -1,
      customData: { command: { name: CommandName.DeviceStartLivestream, value: 'PRIVATE_PAYLOAD_SENTINEL' } } };
    sdk.emit('station command result', { getSerial: () => 'other' }, { ...result, return_code: 901 });
    sdk.emit('station command result', station, { ...result, channel: 2, return_code: 902 });
    sdk.emit('station command result', station, { ...result, customData: undefined, return_code: 903 });
    sdk.emit('station command result', station, result);
    abort.abort(); await opening;
    assert.match(output, /start command rejected \(code -1\)/);
    assert.match(output, /without video: start response=rejected; P2P=connected; SDK stream=inactive/);
    assert.doesNotMatch(output, /PRIVATE_PAYLOAD_SENTINEL|901|902|903/);
    for (const event of ['station command result', 'station connect', 'station close']) {
      assert.equal(sdk.listenerCount(event), 0, `no stale ${event} observer`);
    }
    await driver.stop();
  } finally { process.stdout.write = write; }
});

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
    await driver.stop(); assert.equal(video.destroyed, true); assert.equal(sdk.stops, 1);
  } finally { clearTimeout(keepAlive); }
});

test('an uncancellable SDK command timeout retires the driver instead of allowing reuse', async () => {
  const keepAlive = setTimeout(() => {}, 6000);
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

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
const command = (id, camera = 'top', expiresAt = Date.now() + 25_000) => ({ id, camera, expiresAt: new Date(expiresAt).toISOString() });
const untilAbort = (signal) => new Promise((resolve) => {
  if (signal.aborted) resolve();
  else signal.addEventListener('abort', resolve, { once: true });
});

test('manual switches abort and await cleanup, keep only the latest request, and dedupe claimed retries', async () => {
  const cleanup = deferred(), finish = deferred(), order = [];
  let concurrent = 0, maximum = 0;
  const relay = new Relay(config, noopDriver, noopApi, async (kind, signal, request) => {
    concurrent++; maximum = Math.max(maximum, concurrent);
    order.push(request?.id || kind);
    if (kind === 'ring') {
      await untilAbort(signal); order.push('aborted'); await cleanup.promise; order.push('cleaned');
    } else {
      assert.equal(request.camera, 'bottom'); await finish.promise;
    }
    concurrent--;
  });
  relay.signal('configured', true, 'ring'); await tick();
  const top = command('top-request'), bottom = command('bottom-request', 'bottom');
  assert.equal(relay.request(top), true); assert.equal(relay.request(top), false);
  assert.equal(relay.request(bottom), true); assert.equal(relay.request(bottom), false);
  assert.equal(relay.signal('configured', true, 'person'), false);
  await tick(); assert.deepEqual(order, ['ring', 'aborted']);
  cleanup.resolve(); await tick();
  assert.deepEqual(order, ['ring', 'aborted', 'cleaned', 'bottom-request']);
  assert.equal(relay.request(top), false); assert.equal(relay.request(bottom), false);
  finish.resolve(); assert.equal(await relay.idle(), true); assert.equal(maximum, 1);
  assert.equal(relay.request(bottom), false, 'completed claimed IDs cannot replay');
  await relay.shutdown();
});

test('a new manual request bypasses the automatic debounce', async () => {
  const runs = [];
  const relay = new Relay(config, noopDriver, noopApi, async (kind, _signal, request) => { runs.push(request?.id || kind); });
  relay.signal('configured', true, 'person'); await relay.idle();
  assert.equal(relay.signal('configured', true, 'ring'), false);
  assert.equal(relay.request(command('top-request')), true); await relay.idle();
  assert.equal(relay.request(command('bottom-request', 'bottom')), true); await relay.idle();
  assert.deepEqual(runs, ['person', 'top-request', 'bottom-request']);
  await relay.shutdown();
});

test('expired or invalid commands cannot start, including expiry while old cleanup is pending', async () => {
  const cleanup = deferred(), runs = [];
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    const relay = new Relay(config, noopDriver, noopApi, async (kind, signal) => {
      runs.push(kind); await untilAbort(signal); await cleanup.promise;
    });
    assert.equal(relay.request(command('expired', 'top', now - 1)), false);
    assert.equal(relay.request({ ...command('invalid'), camera: 'side' }), false);
    relay.signal('configured', true, 'ring'); await tick();
    assert.equal(relay.request(command('waiting', 'top', now + 1000)), true);
    now += 1001; cleanup.resolve(); await relay.idle();
    assert.deepEqual(runs, ['ring']); await relay.shutdown();
  } finally { Date.now = realNow; cleanup.resolve(); }
});

test('shutdown cancels the active manual session, waits for cleanup, and discards a waiting switch', async () => {
  const cleanup = deferred(), runs = [];
  const relay = new Relay(config, noopDriver, noopApi, async (_kind, signal, request) => {
    runs.push(request.id); await untilAbort(signal); await cleanup.promise;
  });
  relay.request(command('top-request')); await tick();
  relay.request(command('bottom-request', 'bottom'));
  let closed = false;
  const shutdown = relay.shutdown().then(() => { closed = true; });
  await tick(); assert.equal(closed, false);
  assert.equal(relay.request(command('after-shutdown')), false);
  cleanup.resolve(); await shutdown;
  assert.deepEqual(runs, ['top-request']); assert.equal(relay.signal('configured', true, 'ring'), false);
});

test('server rejection of a superseded command never opens SDK video and reports only its ID', async () => {
  const failed = [], events = [];
  const relay = new Relay(config, {
    async open() { assert.fail('superseded command must not start SDK'); }, async stop() {},
  }, {
    ...noopApi,
    async createEvent(event) { events.push(event); throw new RelayError('frame_HTTP_409'); },
    async failCommand(id, signal) { assert.equal(signal.aborted, false); failed.push(id); },
  });
  relay.request(command('superseded-command', 'bottom')); assert.equal(await relay.idle(), false);
  assert.equal(events[0].eventId, 'superseded-command'); assert.equal(events[0].commandId, 'superseded-command');
  assert.equal(events[0].kind, 'manual'); assert.equal('camera' in events[0], false);
  assert.deepEqual(failed, ['superseded-command']); await relay.shutdown();
});

test('the first-segment startup limit stays 15 seconds and is additionally capped by command expiry', async () => {
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    for (const [expiry, elapsed] of [[25_000, 15_001], [1000, 1001]]) {
      const stops = [];
      const relay = new Relay(config, {
        async open() { assert.fail('no SDK start after either startup deadline'); }, async stop() {},
      }, {
        ...noopApi,
        async createEvent() { now += elapsed; return { id: 'event', expiresAt: new Date(now + 60_000).toISOString() }; },
        async stop(id) { stops.push(id); },
      });
      relay.request(command(`expiry-${expiry}`, 'top', now + expiry));
      assert.equal(await relay.idle(), false); assert.deepEqual(stops, ['event']); await relay.shutdown();
    }
  } finally { Date.now = realNow; }
});

test('failed local cleanup prevents a new SDK or FFmpeg session', async () => {
  let starts = 0;
  const relay = new Relay(config, {
    async open() { starts++; throw new RelayError('fake_start_failure'); },
    async stop() { throw new RelayError('fake_stop_failure'); },
  }, { ...noopApi, async createEvent() { return { id: 'event', expiresAt: new Date(Date.now() + 60_000).toISOString() }; } });
  relay.request(command('first')); await relay.idle();
  assert.equal(relay.request(command('second')), false); assert.equal(starts, 1);
  await relay.shutdown();
});

test('SDK cancellation waits for the start command before stop and allows a later crop to open', async () => {
  const sdk = new FakeSdk(), starting = deferred(), order = [];
  sdk.startStationLivestream = async () => { order.push('start'); await starting.promise; order.push('started'); };
  sdk.stopStationLivestream = async () => { order.push('stop'); sdk.confirmStop(); };
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('settled SDK must remain reusable'));
  const abort = new AbortController();
  const opening = driver.open(abort.signal);
  const stopped = assert.rejects(opening, /live_startup_exceeded_15_seconds/).then(() => driver.stop());
  abort.abort(); await tick(); assert.deepEqual(order, ['start']);
  starting.resolve(); await stopped; assert.deepEqual(order, ['start', 'started', 'stop']);
  const next = driver.open(deadlineSignal(Date.now() + 2500));
  sdk.emit('station livestream start', {}, device(), metadata, new Readable({ read() {} }), Readable.from([]));
  await next; await driver.stop();
  assert.deepEqual(order, ['start', 'started', 'stop', 'start', 'started', 'stop']);
});

test('repeated SDK cleanup calls share a stop and exclude a new start until it settles', async () => {
  const sdk = new FakeSdk(), stopping = deferred();
  let stops = 0;
  sdk.stopStationLivestream = async () => { stops++; await stopping.promise; sdk.confirmStop(); };
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('must not retire'));
  const first = driver.stop(), second = driver.stop();
  await tick(); assert.equal(stops, 1);
  await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_already_streaming/);
  const late = new Readable({ read() {} });
  sdk.emit('station livestream start', {}, device(), metadata, late, Readable.from([]));
  await tick(); assert.equal(stops, 1); assert.equal(late.destroyed, true);
  stopping.resolve(); await Promise.all([first, second]);
  const next = driver.open(deadlineSignal(Date.now() + 1000));
  sdk.emit('station livestream start', {}, device(), metadata, new Readable({ read() {} }), Readable.from([]));
  await next; await driver.stop(); assert.equal(stops, 2);
});

test('manual replacement waits for both SDK cleanup and remote stop before creating its event', async () => {
  const opened = deferred(), driverCleaned = deferred(), remoteStopped = deferred();
  const events = [], stops = [];
  let opens = 0, driverStops = 0;
  const relay = new Relay(config, {
    async open(signal) {
      opens++;
      if (opens === 1) { opened.resolve(); await untilAbort(signal); }
      throw new RelayError('fixture_cancelled');
    },
    async stop() { driverStops++; if (driverStops === 1) await driverCleaned.promise; },
  }, {
    ...noopApi,
    async createEvent(event) { events.push(event.eventId); return { id: event.eventId, expiresAt: new Date(Date.now() + 60_000).toISOString() }; },
    async stop(id) { stops.push(id); if (stops.length === 1) await remoteStopped.promise; },
  });
  relay.request(command('top-request')); await opened.promise;
  relay.request(command('bottom-request', 'bottom')); await tick();
  assert.deepEqual(events, ['top-request']); assert.deepEqual(stops, ['top-request']);
  driverCleaned.resolve(); await tick(); assert.deepEqual(events, ['top-request']);
  remoteStopped.resolve(); await relay.idle();
  assert.deepEqual(events, ['top-request', 'bottom-request']);
  assert.deepEqual(stops, ['top-request', 'bottom-request']); assert.equal(opens, 2); assert.equal(driverStops, 2);
  await relay.shutdown();
});

function queuedStationSdk() {
  const sdk = new EventEmitter(), starts = [], stops = [];
  const camera = { ...device(), getStationSerial: () => 'station', getChannel: () => 1, hasCommand: () => true };
  const station = {
    active: false,
    connected: true,
    getSerial: () => 'station', isConnected() { return this.connected; },
    close() { this.connected = false; this.active = false; sdk.emit('station close', this); },
    isLiveStreaming() { return this.active; },
    startLivestream() {
      starts.push(() => {
        this.active = true; this.connected = true;
        sdk.onStartStationLivestream(this, 1, metadata, new Readable({ read() {} }), Readable.from([]));
      });
    },
    stopLivestream() {
      stops.push(() => {
        this.active = false; sdk.onStopStationLivestream(this, 1);
        sdk.emit('station command result', this,
          { command_type: CommandType.CMD_STOP_REALTIME_MEDIA, channel: 1, return_code: 0 });
      });
    },
  };
  for (const method of ['getDevice', 'getStation', 'getStationDevice', 'startStationLivestream',
    'stopStationLivestream', 'onStartStationLivestream', 'onStopStationLivestream', 'setCameraMaxLivestreamDuration']) {
    sdk[method] = EufySecurity.prototype[method];
  }
  sdk.devices = { configured: camera }; sdk.stations = { station };
  sdk.cameraStationLivestreamTimeout = new Map();
  return {
    sdk, station, starts, stops,
    dispose() { for (const timer of sdk.cameraStationLivestreamTimeout.values()) clearTimeout(timer); },
  };
}

test('actual SDK queued stop blocks replacement until its matching station callback is delivered', async () => {
  const fixture = queuedStationSdk(), { sdk, station, starts, stops } = fixture;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('confirmed stop must remain reusable'));
  try {
    const first = driver.open(deadlineSignal(Date.now() + 1000));
    await tick(); assert.equal(starts.length, 1); starts.shift()(); await first;
    let stopped = false;
    const stopping = driver.stop().then(() => { stopped = true; });
    await tick(); assert.equal(stops.length, 1); assert.equal(station.active, true); assert.equal(stopped, false);
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_already_streaming/);
    sdk.emit('station livestream stop', station, device('other'));
    await tick(); assert.equal(stopped, false);
    stops.shift()();
    assert.equal(station.active, false); assert.equal(stopped, false);
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_already_streaming/);
    await stopping;
    const replacement = driver.open(deadlineSignal(Date.now() + 2500));
    await tick(); assert.equal(starts.length, 0, 'restart waits for the camera settling interval');
    await new Promise((resolve) => setTimeout(resolve, 1050));
    assert.equal(starts.length, 1); starts.shift()(); await replacement;
    const cleanup = driver.stop(); await tick(); stops.shift()(); await cleanup;
  } finally { fixture.dispose(); }
});

test('actual SDK already inactive stop needs no missing callback and clears its stream timeout', async () => {
  const fixture = queuedStationSdk(), { sdk, station, starts, stops } = fixture;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('inactive station must remain reusable'));
  try {
    await driver.stop(); assert.equal(stops.length, 0);
    const first = driver.open(deadlineSignal(Date.now() + 1000));
    await tick(); starts.shift()(); await first;
    station.active = false; sdk.onStopStationLivestream(station, 1); await tick();
    await driver.stop(); assert.equal(stops.length, 0); assert.equal(sdk.cameraStationLivestreamTimeout.size, 0);
  } finally { fixture.dispose(); }
});

test('a local stop callback cannot release a replacement before the matching camera acknowledgement', async () => {
  const fixture = queuedStationSdk(), { sdk, station, starts, stops } = fixture;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('acknowledged stop must remain reusable'));
  const acknowledgement = { command_type: CommandType.CMD_STOP_REALTIME_MEDIA, channel: 1, return_code: 0 };
  try {
    const first = driver.open(deadlineSignal(Date.now() + 1000));
    await tick(); starts.shift()(); await first;
    let stopped = false;
    const stopping = driver.stop().then(() => { stopped = true; });
    await tick(); assert.equal(stops.length, 1);
    // The real SDK ends its local stream when sending STOP, before the response arrives.
    station.active = false; sdk.onStopStationLivestream(station, 1);
    await tick(); assert.equal(stopped, false, 'local stream teardown is not a camera acknowledgement');
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_already_streaming/);
    sdk.emit('station command result', { getSerial: () => 'other-station' }, acknowledgement);
    sdk.emit('station command result', station, { ...acknowledgement, channel: 2 });
    sdk.emit('station command result', station, { ...acknowledgement, command_type: CommandType.CMD_START_REALTIME_MEDIA });
    await tick(); assert.equal(stopped, false, 'unrelated command responses cannot confirm this stop');
    sdk.emit('station command result', station, acknowledgement);
    await stopping; assert.equal(stopped, true);
  } finally { fixture.dispose(); }
});

test('a rejected camera stop retires the driver even after local teardown', async () => {
  const sdk = new FakeSdk(); let retired = 0;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => { retired++; });
  const first = driver.open(deadlineSignal(Date.now() + 1000));
  sdk.emit('station livestream start', {}, device(), metadata, new Readable({ read() {} }), Readable.from([]));
  await first;
  sdk.stopStationLivestream = async () => { sdk.confirmStop(-1); };
  await assert.rejects(driver.stop(), /sdk_stop_rejected_restart_required/);
  assert.equal(retired, 1); assert.equal(sdk.listenerCount('station command result'), 0);
  await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_retired_restart_required/);
});

test('a missing camera acknowledgement retires the driver and removes its response listener', { timeout: 5000 }, async () => {
  const sdk = new FakeSdk(); let retired = 0;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => { retired++; });
  const first = driver.open(deadlineSignal(Date.now() + 1000));
  sdk.emit('station livestream start', {}, device(), metadata, new Readable({ read() {} }), Readable.from([]));
  await first;
  sdk.stopStationLivestream = async () => { sdk.emit('station livestream stop', {}, device()); };
  const keepAlive = setTimeout(() => {}, 4000);
  try {
    await assert.rejects(driver.stop(), /sdk_stop_acknowledgement_timeout_restart_required/);
    assert.equal(retired, 1); assert.equal(sdk.listenerCount('station command result'), 0);
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_retired_restart_required/);
  } finally { clearTimeout(keepAlive); }
});

test('a start with no video cleans up using the stop response and confirmed transport close, without a missing stream event', async () => {
  const fixture = queuedStationSdk(), { sdk, station, starts, stops } = fixture;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('confirmed transport teardown must remain reusable'));
  const originalStop = station.stopLivestream;
  try {
    const first = driver.open(deadlineSignal(Date.now() + 25));
    const failure = assert.rejects(first, /live_startup_exceeded_15_seconds/);
    await tick(); starts.shift(); station.active = true; // command sent, no decoded video
    await failure;
    station.stopLivestream = () => {
      station.active = false;
      sdk.emit('station command result', station,
        { command_type: CommandType.CMD_STOP_REALTIME_MEDIA, channel: 1, return_code: 0 });
    };
    await driver.stop(); assert.equal(station.connected, false);
    station.stopLivestream = originalStop;
    const next = driver.open(deadlineSignal(Date.now() + 2500));
    await tick(); assert.equal(starts.length, 0);
    await new Promise((resolve) => setTimeout(resolve, 1050));
    starts.shift()(); await next;
    const cleanup = driver.stop(); await tick(); stops.shift()(); await cleanup;
    assert.equal(station.connected, false);
  } finally { fixture.dispose(); }
});

test('replacement remains blocked until the matching station transport close is confirmed', async () => {
  const fixture = queuedStationSdk(), { sdk, station, starts, stops } = fixture;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => assert.fail('confirmed transport must remain reusable'));
  const originalClose = station.close;
  let closing = false;
  try {
    const first = driver.open(deadlineSignal(Date.now() + 1000));
    await tick(); starts.shift()(); await first;
    station.close = () => { closing = true; };
    let stopped = false;
    const cleanup = driver.stop().then(() => { stopped = true; });
    await tick(); stops.shift()(); await tick(); assert.equal(closing, true);
    assert.equal(stopped, false);
    sdk.emit('station close', { getSerial: () => 'other' }); await tick(); assert.equal(stopped, false);
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_already_streaming/);
    originalClose.call(station); await cleanup;
    assert.equal(stopped, true); assert.equal(sdk.listenerCount('station close'), 0);
  } finally { fixture.dispose(); }
});

test('missing station transport close retires the driver and removes its close listener', { timeout: 5000 }, async () => {
  const fixture = queuedStationSdk(), { sdk, station, starts, stops } = fixture;
  let retired = 0;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => { retired++; });
  const keepAlive = setTimeout(() => {}, 4000);
  try {
    const first = driver.open(deadlineSignal(Date.now() + 1000));
    await tick(); starts.shift()(); await first;
    station.close = () => {};
    const cleanup = assert.rejects(driver.stop(), /sdk_station_disconnect_timeout_restart_required/);
    await tick(); stops.shift()(); await cleanup;
    assert.equal(retired, 1); assert.equal(sdk.listenerCount('station close'), 0);
    await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_retired_restart_required/);
  } finally { clearTimeout(keepAlive); fixture.dispose(); }
});

test('cancelling during camera settling never sends a late start or retires a safely stopped driver', async () => {
  const sdk = new FakeSdk(); let retired = 0;
  const driver = new EufyDriver(sdk, 'configured', () => {}, () => { retired++; });
  const first = driver.open(deadlineSignal(Date.now() + 1000));
  sdk.emit('station livestream start', {}, device(), metadata, new Readable({ read() {} }), Readable.from([]));
  await first; await driver.stop();
  const abort = new AbortController();
  const cancelled = assert.rejects(driver.open(abort.signal), /live_startup_exceeded_15_seconds/);
  await tick(); assert.equal(sdk.starts, 1);
  abort.abort(); await cancelled; await driver.stop();
  await new Promise((resolve) => setTimeout(resolve, 1050));
  assert.equal(sdk.starts, 1, 'no delayed SDK command after cancellation');
  assert.equal(retired, 0);
});

test('missing stop confirmation retires the actual SDK driver even when the station already reports inactive', { timeout: 8000 }, async () => {
  for (const active of [true, false]) {
    const fixture = queuedStationSdk(), { sdk, station, starts } = fixture;
    let retired = 0;
    const driver = new EufyDriver(sdk, 'configured', () => {}, () => { retired++; });
    const keepAlive = setTimeout(() => {}, 4000);
    try {
      const first = driver.open(deadlineSignal(Date.now() + 1000));
      await tick(); starts.shift()(); await first;
      station.active = active;
      const listeners = sdk.listenerCount('station livestream stop');
      await assert.rejects(driver.stop(), /sdk_stop_confirmation_timeout_restart_required/);
      assert.equal(retired, 1); assert.equal(sdk.listenerCount('station livestream stop'), listeners);
      await assert.rejects(driver.open(deadlineSignal(Date.now() + 1000)), /sdk_retired_restart_required/);
    } finally { clearTimeout(keepAlive); fixture.dispose(); }
  }
});
