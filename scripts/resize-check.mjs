import {chromium,expect} from '@playwright/test';
import PocketBase from 'pocketbase';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {initialLayout,newWidget} from '../src/lib/layout.ts';
const credentials=JSON.parse(readFileSync('.local/preview-credentials.json','utf8'));
if(new URL(credentials.url).hostname!=='127.0.0.1')throw new Error('Local preview checks only.');
const api=new PocketBase(credentials.url);
await api.collection('users').authWithPassword(credentials.email,credentials.password);
const layout=initialLayout();
const clock=newWidget('clock');clock.settings.title='Resize test clock';clock.w=3;clock.h=2;
const note=newWidget('note',8,5);note.settings.title='Collision test note';note.w=4;note.h=3;
layout.widgets=[clock,note];
const surface=await api.collection('dashboards').create({owner:api.authStore.record.id,title:'Resize verification '+Date.now(),draft:layout});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const errors=[],checks=[];
mkdirSync('.impeccable/review',{recursive:true});
async function open(context){
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(credentials.url+'/editor');
 await page.getByLabel('Email',{exact:true}).fill(credentials.email);
 await page.getByLabel('Password',{exact:true}).fill(credentials.password);
 await page.getByRole('button',{name:'Sign in'}).click();
 await page.getByLabel('Choose surface').selectOption(surface.id);
 await expect(page.getByLabel('Surface name',{exact:true})).toHaveValue(surface.title);
 await page.getByRole('button',{name:'Select Resize test clock',exact:true}).click();
 return page;
}
async function steps(page){return page.locator('.canvas').evaluate(element=>{const style=getComputedStyle(element);return{x:parseFloat(style.gridTemplateColumns)+parseFloat(style.columnGap),y:parseFloat(style.gridTemplateRows)+parseFloat(style.rowGap)};});}
async function drag(page,locator,dx,dy){const box=await locator.boundingBox();const x=box.x+box.width/2,y=box.y+box.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:12});await page.mouse.up();}
try{
 const desktop=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await open(desktop);const step=await steps(page);
 const corner=page.getByRole('button',{name:'Resize Resize test clock width and height',exact:true});
 await drag(page,corner,step.x*2,step.y*2);
 await expect(page.getByLabel('Width',{exact:true})).toHaveValue('5');
 await expect(page.getByLabel('Height',{exact:true})).toHaveValue('4');checks.push('corner drag changes width and height');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await page.getByText('Draft saved. Your displays are unchanged.').waitFor();
 let record=await api.collection('dashboards').getOne(surface.id);
 if(record.draft.widgets[0].w!==5||record.draft.widgets[0].h!==4)throw new Error('Resized dimensions were not saved.');checks.push('resized dimensions persist');
 const width=page.getByRole('button',{name:'Resize Resize test clock width',exact:true});
 const height=page.getByRole('button',{name:'Resize Resize test clock height',exact:true});
 await width.focus();await page.keyboard.press('ArrowLeft');
 await expect(page.getByLabel('Width',{exact:true})).toHaveValue('4');
 await height.focus();await page.keyboard.press('ArrowUp');
 await expect(page.getByLabel('Height',{exact:true})).toHaveValue('3');checks.push('keyboard resize');
 await drag(page,width,step.x,0);await drag(page,height,0,step.y);
 await expect(page.getByLabel('Width',{exact:true})).toHaveValue('5');
 await expect(page.getByLabel('Height',{exact:true})).toHaveValue('4');checks.push('individual edge resizing');
 await drag(page,page.getByRole('button',{name:'Select Resize test clock',exact:true}),step.x*7,step.y*4);
 await expect(page.getByLabel('Column',{exact:true})).toHaveValue('1');
 await expect(page.getByLabel('Row',{exact:true})).toHaveValue('1');
 await page.getByText('That space is occupied. The widget was left unchanged.').waitFor();checks.push('collision rejection');
 await drag(page,width,step.x*100,0);await expect(page.getByLabel('Width',{exact:true})).toHaveValue('12');checks.push('resize constrained to frame');
 const cornerBox=await corner.boundingBox();await page.mouse.move(cornerBox.x+15,cornerBox.y+15);await page.mouse.down();await page.mouse.move(cornerBox.x-step.x*2,cornerBox.y-step.y,{steps:8});await page.keyboard.press('Escape');await page.mouse.up();
 await expect(page.getByLabel('Width',{exact:true})).toHaveValue('12');await expect(page.getByLabel('Height',{exact:true})).toHaveValue('4');checks.push('escape cancels without mutation');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Draft saved. Your displays are unchanged.').waitFor();
 await page.screenshot({path:'.impeccable/review/resize-desktop.png',fullPage:true});
 const mobile=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 const phone=await open(mobile);const mobileStep=await steps(phone);const session=await mobile.newCDPSession(phone);
 async function touchDrag(locator,dx,dy){const rect=await locator.boundingBox();const x=rect.x+rect.width/2,y=rect.y+rect.height/2;await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});for(let i=1;i<=10;i++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/10,y:y+dy*i/10,id:1}]});await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 await phone.getByRole('button',{name:'Done',exact:true}).click();
 await phone.getByRole('button',{name:'Resize',exact:true}).click();
 await touchDrag(phone.getByRole('button',{name:'Resize Resize test clock width',exact:true}),-mobileStep.x*2,0);
 await phone.getByRole('button',{name:'Done resizing',exact:true}).click();
 await touchDrag(phone.getByRole('button',{name:'Select Resize test clock',exact:true}),mobileStep.x*2,0);
 await phone.getByRole('button',{name:'Edit widget',exact:true}).click();
 await expect(phone.getByLabel('Width',{exact:true})).toHaveValue('10');checks.push('touch resize');
 await expect(phone.getByLabel('Column',{exact:true})).toHaveValue('3');checks.push('touch dragging');
 await phone.getByRole('button',{name:'Done',exact:true}).click();
 await phone.screenshot({path:'.impeccable/review/resize-mobile.png',fullPage:true});
 if(await phone.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Mobile overflow');
 if(errors.length)throw new Error(errors.join('\n'));
 writeFileSync('.local/resize-results.json',JSON.stringify({passed:true,checks,errors},null,2));console.log('Resize checks passed:',checks.join('; '));
}finally{await browser.close();await api.collection('dashboards').delete(surface.id);}
