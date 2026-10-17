import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const windows=readFileSync(new URL('../public/setup/eufy-windows.txt',import.meta.url),'utf8');

test('only the Windows setup prompt is offered, without production deployment instructions',()=>{
  assert.equal(existsSync(new URL('../public/setup/eufy-deploy.txt',import.meta.url)),false);
  assert.doesNotMatch(windows,/eufy-deploy/);
  assert.ok(windows.includes('do not change the production server'));
  const settings=readFileSync(new URL('../src/lib/DoorSettings.svelte',import.meta.url),'utf8');
  assert.doesNotMatch(settings,/deploymentPrompt|Copy deployment prompt|eufy-deploy/);
  assert.equal((settings.match(/<textarea class="setup-prompt"/g)||[]).length,1);
});

test('Windows prompt covers the actual relay workflow, private secrets and real hardware verification',()=>{
  for(const content of ['terminal access','Node.js 24+','FFmpeg','ffprobe','npm ci --ignore-scripts','npm run build','npm run test:live','npm start','FRAME_BRIDGE_EMAIL','EUFY_DEVICE_SERIAL','local editor','Never ask me to paste secrets','Do not read, print or upload','physical ring','person detection','Task Scheduler','without approval','unverified'])assert.ok(windows.includes(content),content);
  assert.doesNotMatch(windows,/FRAME_BRIDGE_PASSWORD\s*=|EUFY_PASSWORD\s*=/);
});

test('Windows prompt bootstraps a fresh PC from the known main branch without overwriting a checkout',()=>{
  for(const content of ['no repository, Git, Node.js or FFmpeg installed','git clone --branch main --single-branch https://github.com/jt7991/frame-dashboard.git C:\\Frame','With my approval','outside OneDrive','Code > Download ZIP','sign in privately','worktree status','do not overwrite files','bridge/eufy/package.json'])assert.ok(windows.includes(content),content);
  assert.doesNotMatch(windows,/ask me where to obtain the current checkout/);
});

test('the editor copies the static Windows prompt, not the credential field, and offers manual fallback',()=>{
  const settings=readFileSync(new URL('../src/lib/DoorSettings.svelte',import.meta.url),'utf8');
  assert.match(settings,/setup\/eufy-windows\.txt\?raw/);
  assert.match(settings,/clipboard\.writeText\(windowsPrompt\)/);
  assert.match(settings,/field\?\.select\(\)/);
});
