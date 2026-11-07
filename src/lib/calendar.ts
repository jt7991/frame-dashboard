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
export function dayLabel(day:string){return new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});}
