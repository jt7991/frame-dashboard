import { boardsOf, photoScreenOrder, type Layout } from './layout.ts';

export type ScreenId = string;
export interface ScheduleWindow { id:string; days:number[]; start:string; end:string; screens:ScreenId[]; interval?:number }
export interface ScreenSchedule { version?:2; enabled:boolean; interval:number; rotation:ScreenId[]; windows:ScheduleWindow[] }
export const screenChoices: {id:ScreenId;label:string}[] = [
  {id:'dashboard',label:'Dashboard'}, {id:'everyday',label:'Photo clock'},
  {id:'forecast',label:'Forecast'}, {id:'calendar',label:'Calendar'},
];
export function screenChoicesFor(layout:Layout): {id:string;label:string}[] {
  return boardsOf(layout).map(board=>({id:board.id,label:board.name}));
}
export const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const weekDays = [1,2,3,4,5,6,0];
export const minScheduleInterval = 15;
export const maxScheduleInterval = 3600;
export const scheduleIntervalError = 'Enter a whole number from 15 to 3600 seconds.';

type IntervalRule = ScreenSchedule | ScheduleWindow;
// Keep the last valid edit with the draft rule even if the Schedule tab unmounts.
const previousIntervals = new WeakMap<IntervalRule,number>();

export function validScheduleInterval(value:number|undefined): value is number {
  return value!==undefined && Number.isInteger(value) && value>=minScheduleInterval && value<=maxScheduleInterval;
}
export function lastValidScheduleInterval(rule:IntervalRule):number {
  return validScheduleInterval(rule.interval) ? rule.interval : previousIntervals.get(rule) ?? 60;
}
export function editScheduleInterval(rule:IntervalRule,value:number|undefined):void {
  if(validScheduleInterval(rule.interval))previousIntervals.set(rule,rule.interval);
  rule.interval=value ?? NaN;
}
export function normalizeHiddenScheduleIntervals(schedule:ScreenSchedule):void {
  if(schedule.rotation.length<2&&!validScheduleInterval(schedule.interval))schedule.interval=lastValidScheduleInterval(schedule);
  for(const block of schedule.windows){
    if(block.screens.length<2&&block.interval!==undefined&&!validScheduleInterval(block.interval)){
      block.interval=lastValidScheduleInterval(block);
    }
  }
}
export function newSchedule(layout:Layout):ScreenSchedule {
  const start = layout.theme.horizonView === 'forecast' ? 'forecast' : layout.theme.horizonView === 'calendar' ? 'calendar' : 'everyday';
  const screens = photoScreenOrder(layout);
  const ordered = [...screens.slice(screens.indexOf(start)),...screens.slice(0,screens.indexOf(start))];
  return {version:2,enabled:true,interval:validScheduleInterval(layout.theme.rotationInterval)?layout.theme.rotationInterval:60,
    rotation:layout.theme.presentation !== 'horizon' ? ['dashboard'] : (layout.theme.rotateScreens ?? layout.theme.horizonView === 'rotate') ? ordered : [start],windows:[]};
}
// Read old cached publications through the same schedule player, never a second timer.
export function scheduleFor(layout:Layout):ScreenSchedule {
  if(layout.schedule?.version===2)return layout.schedule;
  const legacy=newSchedule(layout),saved=layout.schedule;
  if(!saved)return legacy;
  const interval=validScheduleInterval(saved.interval)?saved.interval:60;
  return {...saved,version:2,rotation:saved.enabled?saved.rotation:legacy.rotation,interval:saved.enabled?interval:legacy.interval,
    windows:saved.windows.map(w=>({...w,interval:w.interval===undefined?interval:lastValidScheduleInterval(w)}))};
}
export function upgradeSchedule(layout:Layout):void {
  if(layout.theme.kind==='eink')return;
  layout.schedule=scheduleFor(layout);
  normalizeHiddenScheduleIntervals(layout.schedule);
  delete layout.theme.rotateScreens;delete layout.theme.rotationInterval;
  if(layout.theme.horizonView==='rotate')layout.theme.horizonView='everyday';
}
export function minutes(time:string):number { const [h,m]=time.split(':').map(Number); return h*60+m; }
export function windowActive(window:ScheduleWindow,day:number,minute:number):boolean {
  const start=minutes(window.start),end=minutes(window.end);
  if(start===end)return false;
  return start < end ? window.days.includes(day) && minute>=start && minute<end
    : (window.days.includes(day) && minute>=start) || (window.days.includes((day+6)%7) && minute<end);
}
export function scheduleAt(schedule:ScreenSchedule,day:number,minute:number) {
  const window=schedule.enabled ? schedule.windows.find(w=>windowActive(w,day,minute)) : undefined;
  return {screens:window?.screens || schedule.rotation,key:window?`block:${window.id}`:'usual',interval:window?.interval ?? schedule.interval,window};
}
export function scheduleTime(date:Date,timezone:string):{day:number;minute:number} {
  if(!timezone)return {day:date.getDay(),minute:date.getHours()*60+date.getMinutes()};
  let parts:Intl.DateTimeFormatPart[];
  try{parts=new Intl.DateTimeFormat('en-US',{timeZone:timezone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);}
  catch{return scheduleTime(date,'');} // Match the clock's local fallback for legacy or unsupported zones.
  const part=(type:string)=>parts.find(p=>p.type===type)?.value || '';
  return {day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(part('weekday')),minute:Number(part('hour'))*60+Number(part('minute'))};
}
type ScheduleIssue = {message:string; field:'interval'|'screens'|'days'|'time'; blocks:number[]};

export function scheduleIssues(schedule:ScreenSchedule, allowed?:readonly string[]):ScheduleIssue[] {
  const issues:ScheduleIssue[]=[];
  const add=(field:ScheduleIssue['field'],message:string,...blocks:number[])=>issues.push({field,message,blocks});
  function checkScreens(screens:string[],block?:number){
    const blocks=block===undefined?[]:[block];
    const rule=block===undefined?'Default rule':`Block ${block+1}`;
    if(!screens.length)add('screens',`${rule}: choose at least one screen.`,...blocks);
    if(screens.length>12)add('screens',`${rule}: choose at most 12 screens.`,...blocks);
    if(new Set(screens).size!==screens.length)add('screens',`${rule}: choose each screen once.`,...blocks);
    if(allowed&&screens.some(id=>!allowed.includes(id)))add('screens',`${rule}: choose a layout or photo screen.`,...blocks);
  }
  if(!validScheduleInterval(schedule.interval))add('interval',`Default rule: ${scheduleIntervalError}`);
  checkScreens(schedule.rotation);
  for(const [i,w] of schedule.windows.entries()){
    if((w.interval!==undefined||(schedule.version===2&&w.screens.length>1))&&!validScheduleInterval(w.interval))add('interval',`Block ${i+1}: ${scheduleIntervalError}`,i);
    if(!w.days.length)add('days',`Block ${i+1}: choose at least one day.`,i);
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.end)||w.start===w.end)add('time',`Block ${i+1}: choose different start and end times.`,i);
    checkScreens(w.screens,i);
    for(let j=0;j<i;j++){
      const other=schedule.windows[j];
      const overlaps=weekDays.some(day=>[minutes(w.start),minutes(other.start),0].some(minute=>windowActive(w,day,minute)&&windowActive(other,day,minute)));
      if(overlaps)add('time',`Blocks ${j+1} and ${i+1} overlap. Adjust their days or times.`,j,i);
    }
  }
  return issues;
}
export function scheduleProblems(schedule:ScreenSchedule, allowed?:readonly string[]):string[] {
  return scheduleIssues(schedule,allowed).map(issue=>issue.message);
}
export function dayTimeline(schedule:ScreenSchedule,day:number) {
  const boundaries=new Set([0,1440]);
  for(const w of schedule.windows){boundaries.add(minutes(w.start));boundaries.add(minutes(w.end));}
  const times=[...boundaries].filter(Number.isFinite).sort((a,b)=>a-b);
  const segments:{start:number;end:number;screens:ScreenId[];key:string}[]=[];
  for(let i=0;i<times.length-1;i++){
    const state=scheduleAt(schedule,day,times[i]),last=segments.at(-1);
    if(last?.key===state.key)last.end=times[i+1];
    else segments.push({start:times[i],end:times[i+1],screens:state.screens,key:state.key});
  }
  return segments;
}
export function screenNames(screens:ScreenId[], choices:{id:string;label:string}[]=screenChoices):string { return screens.map(id=>choices.find(s=>s.id===id)?.label).join(' → '); }
export function formatMinute(minute:number):string {
  if(!Number.isFinite(minute))return 'Choose a time';
  if(minute===1440)return 'Midnight';
  return `${Math.floor(minute/60)%12 || 12}${minute%60?':'+String(minute%60).padStart(2,'0'):''} ${minute<720?'AM':'PM'}`;
}
