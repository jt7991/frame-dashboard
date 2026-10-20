import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../dist/config.js';
import { bounded, deadlineSignal, errorCode, RelayError } from '../dist/core.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const env = {
  FRAME_URL: 'https://frame.example.com', FRAME_BRIDGE_EMAIL: 'bridge@example.invalid', FRAME_BRIDGE_PASSWORD: 'frame-secret',
  EUFY_EMAIL: 'eufy@example.invalid', EUFY_PASSWORD: 'eufy-secret', EUFY_DEVICE_SERIAL: 'T8213EXAMPLE12345',
};

test('Frame requires an HTTPS origin, with HTTP allowed only on explicit loopback', () => {
  for (const FRAME_URL of ['https://frame.example.com/', 'http://localhost:8090', 'http://127.0.0.1:8090', 'http://[::1]:8090']) {
    assert.equal(readConfig({ ...env, FRAME_URL }).frameUrl, new URL(FRAME_URL).origin);
  }
  for (const FRAME_URL of ['http://frame.example.com', 'http://192.168.1.2', 'https://user:secret@frame.example.com',
    'https://frame.example.com/path', 'https://frame.example.com/?token=secret', 'ftp://localhost', 'invalid']) {
    assert.throws(() => readConfig({ ...env, FRAME_URL }), RelayError);
  }
});

test('config fails closed without echoing secrets; state and video are local to this package', () => {
  assert.throws(() => readConfig({ ...env, FRAME_BRIDGE_PASSWORD: '' }), /missing_FRAME_BRIDGE_PASSWORD/);
  assert.throws(() => readConfig({ ...env, EUFY_P2P: 'remote' }), /invalid_EUFY_P2P/);
  assert.equal(readConfig(env).videoCrop, 'none');
  assert.equal(readConfig({ ...env, EUFY_VIDEO_CROP: 'top-half' }).videoCrop, 'top-half');
  assert.throws(() => readConfig({ ...env, EUFY_VIDEO_CROP: 'crop=private' }), /invalid_EUFY_VIDEO_CROP/);
  assert.throws(() => readConfig({ ...env, EUFY_DEVICE_SERIAL: '../../secret' }), /invalid_EUFY_DEVICE_SERIAL/);
  assert.match(readConfig(env).stateDir, /bridge[/\\]eufy[/\\]\.state$/);
  assert.equal(errorCode(new Error('token=private password=private')), 'internal_failure');
});

test('bounds uncancellable work and handles late rejections, including already-aborted signals', async () => {
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    await assert.rejects(bounded(new Promise(() => {}), deadlineSignal(Date.now() + 25), 'bounded_timeout'), /bounded_timeout/);
    const controller = new AbortController(); controller.abort();
    await assert.rejects(bounded(Promise.reject(new Error('never print')), controller.signal, 'cancelled'), /cancelled/);
  } finally { clearTimeout(keepAlive); }
});

test('third-party console output cannot leak private payloads; fixed status logs remain available', async () => {
  const moduleUrl = new URL('../dist/core.js', import.meta.url).href;
  const { stdout, stderr } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e',
    `import {silenceThirdPartyConsole, log} from ${JSON.stringify(moduleUrl)}; silenceThirdPartyConsole(); console.log({password:'private'}); console.error('token=private'); log('safe_status');`]);
  assert.match(stdout, /safe_status/); assert.doesNotMatch(stdout, /private|password|token/); assert.equal(stderr, '');
});

test('private status logs rotate within two 256 KiB files and exclude suppressed SDK console output', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'frame-eufy-status-'));
  const moduleUrl = new URL('../dist/core.js', import.meta.url).href;
  try {
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e',
      `import {enableStatusLog, silenceThirdPartyConsole, log} from ${JSON.stringify(moduleUrl)};
      silenceThirdPartyConsole(); enableStatusLog(${JSON.stringify(directory)});
      console.log({password:'PRIVATE_SECRET_SENTINEL'}); console.error('PRIVATE_TOKEN_SENTINEL');
      for (let index=0;index<600;index++) log('safe_status_'+index+' '+ 'x'.repeat(1000));
      log('OVERSIZED_PRIVATE_SENTINEL'.repeat(300));
      process.on('exit', code=>log('Relay process exit: '+code+'.'));`]);
    assert.deepEqual((await readdir(directory)).sort(), ['relay-status.log', 'relay-status.previous.log']);
    for (const name of await readdir(directory)) {
      const info = await stat(join(directory, name));
      assert.ok(info.size > 0 && info.size <= 256 * 1024);
      if (process.platform !== 'win32') assert.equal(info.mode & 0o077, 0);
      const text = await readFile(join(directory, name), 'utf8');
      assert.match(text, /safe_status_/);
      assert.doesNotMatch(text, /PRIVATE_|password|token/i);
    }
    const latest = await readFile(join(directory, 'relay-status.log'), 'utf8');
    assert.match(latest, /status_message_exceeded_limit/);
    assert.match(latest, /Relay process exit: 0/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('a closed terminal cannot prevent private status logging or crash its caller', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'frame-eufy-closed-output-'));
  const moduleUrl = new URL('../dist/core.js', import.meta.url).href;
  try {
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e',
      `import {enableStatusLog, log} from ${JSON.stringify(moduleUrl)};
      enableStatusLog(${JSON.stringify(directory)});
      process.stdout.write=()=>{throw new Error('closed terminal');};
      log('safe_status_after_terminal_closed');`]);
    assert.match(await readFile(join(directory, 'relay-status.log'), 'utf8'), /safe_status_after_terminal_closed/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
