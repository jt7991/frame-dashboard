import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const deployment=readFileSync(new URL('../public/setup/eufy-deploy.txt',import.meta.url),'utf8');
const windows=readFileSync(new URL('../public/setup/eufy-windows.txt',import.meta.url),'utf8');

test('deployment prompt preserves data and requires approval without promising camera connectivity',()=>{
  for(const content of ['docs/coolify.md','uncommitted','/pb/pb_data','my approval','valid certificate','backup','VITE_','does not prove','public/setup/eufy-windows.txt'])assert.ok(deployment.includes(content),content);
});

test('Windows prompt covers the actual relay workflow, private secrets and real hardware verification',()=>{
  for(const content of ['terminal access','Node.js 24+','FFmpeg','ffprobe','npm ci --ignore-scripts','npm run build','npm run test:live','npm start','FRAME_BRIDGE_EMAIL','EUFY_DEVICE_SERIAL','local editor','Never ask me to paste secrets','Do not read, print or upload','physical ring','person detection','Task Scheduler','without approval','unverified'])assert.ok(windows.includes(content),content);
  assert.doesNotMatch(windows,/FRAME_BRIDGE_PASSWORD\s*=|EUFY_PASSWORD\s*=/);
});

test('the editor copies static public prompts, not the credential field, and offers manual fallback',()=>{
  const settings=readFileSync(new URL('../src/lib/DoorSettings.svelte',import.meta.url),'utf8');
  assert.match(settings,/setup\/eufy-deploy\.txt\?raw/);
  assert.match(settings,/setup\/eufy-windows\.txt\?raw/);
  assert.match(settings,/clipboard\.writeText\(setupPrompts\[kind\]\)/);
  assert.match(settings,/field\?\.select\(\)/);
});
