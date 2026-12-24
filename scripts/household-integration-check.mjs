// Real browser + disposable PocketBase. No preview or production account data.
import {chromium} from '@playwright/test';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import {initialLayout} from '../src/lib/layout.ts';

const dir=await mkdtemp(resolve(tmpdir(),'frame-household-browser-'));
const output=resolve('.impeccable/review/household');await mkdir(output,{recursive:true});
const origin='http://127.0.0.1:18109',binary=resolve('.tools/pocketbase'),password=randomBytes(24).toString('hex');
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true});
assert.equal(init.status,0,init.stdout+init.stderr);
const server=spawn(binary,['serve','--http=127.0.0.1:18109','--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
let browser;
const errors=[];
try{
  for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
  const owner=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
  const surface=await admin.collection('dashboards').create({owner:owner.id,title:'Kitchen',draft:initialLayout()});
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,headless:true});
  const ownerContext=await browser.newContext({viewport:{width:1440,height:1000}}),memberContext=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await ownerContext.newPage(),join=await memberContext.newPage();
  for(const target of [page,join])target.on('pageerror',e=>errors.push(e.message));
  async function capture(target,name){
    for(const [size,width,height] of [['desktop',1440,1000],['mobile',390,844]]){
      await target.setViewportSize({width,height});
      assert.ok(await target.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' '+size+' fits viewport');
      await target.screenshot({path:resolve(output,name+'-'+size+'.png'),fullPage:true});
    }
    await target.setViewportSize({width:1440,height:1000});
  }
  await page.goto(origin+'/editor/displays');
  await page.getByLabel('Email',{exact:true}).fill(owner.email);await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Share',exact:true}).click();
  for(const width of [320,375,640,768,900]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'Share fits '+width+'px');
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole('button',{name:'Create invite link',exact:true}).click();
  const invite=page.getByLabel('Private invite link',{exact:true});await invite.waitFor();
  const link=await invite.inputValue();assert.match(link,/\/invite#[a-zA-Z0-9]{64}$/);
  await capture(page,'invite-create');
  await ownerContext.grantPermissions(['clipboard-read','clipboard-write'],{origin});
  await page.getByRole('button',{name:'Copy invite link',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),link);
  await join.goto(link);await join.getByRole('heading',{name:'Join your household',exact:true}).waitFor();
  await capture(join,'invite-accept');
  await join.getByLabel('Email',{exact:true}).fill('member@example.test');
  await join.getByLabel('Password',{exact:true}).fill(password);await join.getByLabel('Confirm password',{exact:true}).fill(password);
  await join.getByRole('button',{name:'Create account & join',exact:true}).click();
  await join.getByLabel('Upload photos',{exact:true}).waitFor({state:'attached'});
  assert.equal(new URL(join.url()).pathname,'/editor/photos');
  await join.getByRole('button',{name:'Layout',exact:true}).click();
  await join.getByLabel('Surface name',{exact:true}).waitFor();
  assert.equal(await join.getByLabel('Surface name',{exact:true}).inputValue(),'Kitchen');
  await join.getByLabel('Surface name',{exact:true}).fill('Our kitchen');
  await join.getByRole('button',{name:'Save draft',exact:true}).click();
  await join.getByText('Draft saved. Your displays are unchanged.').waitFor();
  assert.equal((await admin.collection('dashboards').getOne(surface.id)).owner,owner.id);
  assert.equal((await admin.collection('dashboards').getOne(surface.id)).title,'Our kitchen');
  await join.getByRole('button',{name:'Publish surface',exact:true}).click();
  await join.getByText(/Published revision 1\./).waitFor();
  await join.getByRole('button',{name:'Photos',exact:true}).click();
  await join.getByLabel('New album name',{exact:true}).fill('Family');
  await join.getByRole('button',{name:'Create album',exact:true}).click();
  await join.getByLabel('Album',{exact:true}).locator('option',{hasText:'Family'}).waitFor({state:'attached'});
  await join.getByLabel('Upload photos',{exact:true}).setInputFiles(resolve('public/seasonal/sky.jpg'));
  await join.getByText('1 photo uploaded.',{exact:true}).waitFor();
  assert.equal((await admin.collection('photos').getFirstListItem('')).owner,owner.id);
  assert.equal((await admin.collection('albums').getFirstListItem('')).owner,owner.id);
  await join.getByRole('button',{name:'Share',exact:true}).click();
  await join.getByText('Only the household owner can manage invitations.',{exact:true}).waitFor();
  assert.equal(await join.getByRole('button',{name:'Create invite link',exact:true}).count(),0);
  await page.getByRole('button',{name:'Check status',exact:true}).click();
  await page.getByText('member@example.test',{exact:true}).waitFor();
  await capture(page,'members');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Revoke member access',exact:true}).click();
  await page.getByText('Household access revoked.',{exact:true}).waitFor();
  await join.reload();await join.getByLabel('Choose surface',{exact:true}).waitFor();
  assert.equal(await join.getByLabel('Choose surface',{exact:true}).locator('option',{hasText:'Our kitchen'}).count(),0);
  await join.goto(link);await join.getByLabel('Email',{exact:true}).fill('replay@example.test');
  await join.getByLabel('Password',{exact:true}).fill(password);await join.getByLabel('Confirm password',{exact:true}).fill(password);
  await join.getByRole('button',{name:'Create account & join',exact:true}).click();
  await join.getByRole('alert').filter({hasText:'invalid or expired'}).waitFor();
  assert.equal((await admin.collection('users').getFullList()).length,2);
  await join.goto(origin+'/invite');await join.getByRole('alert').filter({hasText:'incomplete'}).waitFor();
  assert.equal(await join.getByRole('button',{name:'Create account & join',exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('Household browser checks passed: invite, join, shared draft/publish/album/upload, member restrictions, revoke, replay, desktop/mobile overflow and six screenshots in '+output);
}catch(error){
  let index=0;for(const context of browser?.contexts()||[])for(const page of context.pages()){console.error(await page.locator('body').innerText());await page.screenshot({path:resolve(output,'failure-'+index+++'.png'),fullPage:true});}
  throw error;
}finally{
  await browser?.close();
  if(server.exitCode===null){const exited=new Promise(r=>server.once('exit',r));server.kill();await exited;}
  await rm(dir,{recursive:true,force:true});
}
