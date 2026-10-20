import test from 'node:test';
import assert from 'node:assert/strict';
import { assessRelay } from '../dist/monitor.js';

const now = Date.parse('2026-10-20T01:30:00.000Z');
const running = [{ pid: 100, startedAt: '2026-10-20T00:00:00.000Z', privateMB: 90, workingMB: 100 }];
const line = (text, age = 0) => `${new Date(now - age).toISOString()} ${text}`;
const healthy = line('Relay health: uptime=100s; push=connected; RSS=100MB; heap=30MB; external=10MB.');

test('monitor reports a stopped relay once and reports recovery, without changing the relay', () => {
  const baseline = assessRelay(running, healthy, now);
  assert.equal(baseline.report.notify, false);
  const stopped = assessRelay([], healthy, now, baseline.state);
  assert.deepEqual(stopped.report.issues, ['relay_stopped']); assert.equal(stopped.report.notify, true);
  const duplicate = assessRelay([], healthy, now + 1000, stopped.state);
  assert.equal(duplicate.report.notify, false);
  const recovered = assessRelay(running, healthy, now + 2000, duplicate.state);
  assert.equal(recovered.report.event, 'recovered'); assert.equal(recovered.report.notify, true);
});

test('monitor ignores intentional view switches, detects repeated failures, and clears them after successful upload', () => {
  const switches = Array.from({ length: 4 }, (_, index) => line('Live session ended: session_cancelled.', 1000 + index)).join('\n');
  assert.deepEqual(assessRelay(running, switches + '\n' + healthy, now).report.issues, []);
  const failures = Array.from({ length: 3 }, (_, index) => line('Live session ended: live_startup_exceeded_15_seconds.', 1000 + index)).join('\n');
  const failed = assessRelay(running, failures, now);
  assert.ok(failed.report.issues.includes('repeated_video_failures'));
  const recovered = assessRelay(running, failures + '\n' + line('Live video: first complete silent segment uploaded.'), now, failed.state);
  assert.equal(recovered.report.event, 'recovered');
  assert.deepEqual(recovered.report.recentFailureCodes, Array(3).fill('live_startup_exceeded_15_seconds'));
});

test('monitor requires sustained memory or push problems and detects stale heartbeat and duplicate instances', () => {
  const large = [{ ...running[0], privateMB: 700 }];
  const disconnected = line('Eufy push disconnected; automatic alerts need push to reconnect.');
  const first = assessRelay(large, disconnected, now);
  assert.deepEqual(first.report.issues, []);
  const second = assessRelay(large, disconnected, now + 300_000, first.state);
  assert.ok(second.report.issues.includes('sustained_high_memory'));
  assert.ok(second.report.issues.includes('push_remains_disconnected'));
  assert.ok(assessRelay(running, healthy, now + 13 * 60_000).report.issues.includes('status_log_stale_or_missing'));
  assert.ok(assessRelay([...running, { ...running[0], pid: 101 }], healthy, now).report.issues.includes('multiple_relay_instances'));
  const clean = assessRelay(running, healthy, now, second.state);
  assert.equal(clean.report.event, 'recovered');
});
