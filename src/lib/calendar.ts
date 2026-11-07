export interface CalendarAccount {id:string;label:string;account?:string;status:string;legacy:boolean}
export interface CalendarChoice {id:string;label:string;color:string;connection?:string;legacy?:boolean}
export interface CalendarEvent {id:string;calendarId:string;connectionId?:string;title:string;start:string;end:string;allDay:boolean}
export interface CalendarData {status:'ready'|'setup'|'disconnected'|'reconnect'|'error';events:CalendarEvent[];fetchedAt?:number;stale?:boolean;truncated?:boolean}
export function civilDay(date:Date,zone:string){
  const p=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');
}
export function calendarDays(now:Date,zone:string,view:string){
  const today=civilDay(now,zone),date=new Date(today+'T12:00:00Z');
  if(view==='week')date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
  return Array.from({length:view==='day'?1:7},(_,i)=>{const d=new Date(date);d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10);});
}
export function onDay(e:CalendarEvent,day:string,zone:string){
  const start=e.allDay?e.start:civilDay(new Date(e.start),zone);
  const end=e.allDay?e.end:civilDay(new Date(Date.parse(e.end)-1),zone);
  return start<=day&&(e.allDay?end>day:end>=day);
}
export function eventTime(e:CalendarEvent,zone:string){return e.allDay?'All day':new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'}).format(new Date(e.start));}
export function eventRange(e:CalendarEvent,zone:string){
  if(e.allDay)return 'All day';
  const end=new Date(e.end),sameDay=civilDay(new Date(e.start),zone)===civilDay(end,zone);
  const formatter=new Intl.DateTimeFormat('en-US',{timeZone:zone,...(sameDay?{}:{month:'short',day:'numeric'}),hour:'numeric',minute:'2-digit'});
  return `${eventTime(e,zone)} – ${formatter.format(end)}`;
}
export function eventsForDay(events:CalendarEvent[],day:string,zone:string){
  return events.filter(e=>onDay(e,day,zone)).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||(a.allDay&&b.allDay?a.start.localeCompare(b.start):Date.parse(a.start)-Date.parse(b.start)));
}
export function fittingEventCount(bottoms:number[],height:number,moreHeight:number){
  if(bottoms.every(bottom=>bottom<=height+.5))return bottoms.length;
  const limit=height-moreHeight;const first=bottoms.findIndex(bottom=>bottom>limit+.5);
  return first<0?bottoms.length:first;
}
export function nextCalendarEvent(events:CalendarEvent[],now:Date,zone:string){
  const today=civilDay(now,zone),last=calendarDays(now,zone,'agenda')[6],time=now.getTime();
  const upcoming=events.map(event=>({event,day:event.allDay?event.start:civilDay(new Date(event.start),zone)}))
    .filter(({event,day})=>day<=last&&(event.allDay?day>today:Date.parse(event.start)>=time))
    .sort((a,b)=>a.day.localeCompare(b.day)||Number(b.event.allDay)-Number(a.event.allDay)||Date.parse(a.event.start)-Date.parse(b.event.start));
  if(upcoming.length)return {event:upcoming[0].event,ongoing:false};
  const ongoing=events.filter(event=>event.allDay?event.start<=today&&event.end>today:Date.parse(event.start)<time&&Date.parse(event.end)>time)
    .sort((a,b)=>Number(a.allDay)-Number(b.allDay)||Date.parse(b.start)-Date.parse(a.start));
  return ongoing.length?{event:ongoing[0],ongoing:true}:null;
}
export function dayLabel(day:string){return new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});}
