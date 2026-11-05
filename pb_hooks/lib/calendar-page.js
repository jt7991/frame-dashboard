// Google returns timed instances in the requested widget timezone, including UTC offsets.
// This painter also works in Goja without Intl; all-day end dates remain exclusive.
function render(widget,data,now,esc){
  const s=widget.settings||{},title='<h2>'+esc(s.title||'Calendar')+'</h2>';
  if(!s.calendars||!s.calendars.length)return title+'<p>Choose calendars in widget settings.</p>';
  if(!data||data.status!=='ready')return title+'<p>'+({setup:'Choose calendars in widget settings.',disconnected:'Connect Google Calendar in Integrations.',reconnect:'Reconnect Google Calendar in Integrations.'}[data&&data.status]||'Calendar unavailable. Retrying automatically.')+'</p>';
  const moment=require('./calendar-vendor/timezone.js');
  const today=moment(now).tz(s.timezone).format('YYYY-MM-DD'),base=new Date(today+'T12:00:00Z');
  if(s.calendarView==='week')base.setUTCDate(base.getUTCDate()-((base.getUTCDay()+6)%7));
  let html='<div class="cached-calendar"><header>'+title+'<p>'+esc(s.timezone)+'</p></header><div class="cached-days'+(s.calendarView==='week'?' cached-week':'')+'">',count=0,shownDays=0,hiddenDays=0;
  for(let i=0;i<(s.calendarView==='day'?1:7);i++){
    const date=new Date(base);date.setUTCDate(date.getUTCDate()+i);const day=date.toISOString().slice(0,10);
    const events=(data.events||[]).filter(e=>(e.allDay?e.start:moment(e.start).tz(s.timezone).format('YYYY-MM-DD'))<=day&&(e.allDay?e.end>day:moment(Date.parse(e.end)-1).tz(s.timezone).format('YYYY-MM-DD')>=day));
    if(!events.length&&s.calendarView==='agenda')continue;
    if(s.calendarView==='agenda'&&shownDays>=Math.max(1,Math.floor(widget.h/2))){hiddenDays++;continue;}shownDays++;
    const limit=s.calendarView==='week'?widget.h<4?1:3:s.calendarView==='day'?6:2;
    html+='<div><h3>'+esc(moment.utc(day).format('ddd D'))+'</h3>';
    for(const e of events.slice(0,limit)){html+='<div class="cached-event"><strong>'+esc(e.title)+'</strong><span>'+esc(e.allDay?'All day':moment(e.start).tz(s.timezone).format('HH:mm'))+'</span></div>';count++;}
    html+=(!events.length?'<p>No events</p>':events.length>limit?'<p>+'+(events.length-limit)+' more</p>':'')+'</div>';
  }
  if(!count&&s.calendarView==='agenda')html+='<p>No events in the next 7 days.</p>';
  return html+'</div><footer>'+(data.stale?'Saved calendar · update unavailable':'Google Calendar')+(data.truncated?' · some events omitted':'')+(hiddenDays?' · '+hiddenDays+' more days':'')+'</footer></div>';
}
module.exports={render};
