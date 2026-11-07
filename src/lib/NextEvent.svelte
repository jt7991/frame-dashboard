<script lang="ts">
  import {onMount} from 'svelte';
  import {editorPB,displayPB} from './pb';
  import type {Widget} from './layout';
  import {civilDay,dayLabel,eventRange,nextCalendarEvent,type CalendarData} from './calendar';
  let {widget,mode='display'}:{widget:Widget;mode?:'editor'|'display'}=$props();
  const instance=$props.id();
  let data=$state<CalendarData|null>(null),now=$state(new Date()),failed=$state(false);
  const request=$derived(JSON.stringify({settings:widget.settings,mode}));
  const zone=$derived.by(()=>{try{new Intl.DateTimeFormat('en',{timeZone:widget.settings.timezone});return widget.settings.timezone||'UTC';}catch{return 'UTC';}});
  const viewState=$derived(!widget.settings.calendars?.length?'setup':data?.status||'loading');
  const next=$derived(viewState==='ready'?nextCalendarEvent(data?.events||[],now,zone):null);
  const message=$derived(viewState==='setup'?'Choose calendars in the Calendar photo screen’s settings.':viewState==='reconnect'?'Reconnect Google Calendar in Integrations.':viewState==='disconnected'?'Connect Google Calendar in Integrations.':viewState==='loading'?'Loading next event…':'Calendar unavailable. Retrying automatically.');
  const when=$derived.by(()=>{
    if(!next)return '';
    if(next.ongoing)return next.event.allDay?'Today':'Happening now';
    const day=next.event.allDay?next.event.start:civilDay(new Date(next.event.start),zone);
    return day===civilDay(now,zone)?'Today':dayLabel(day);
  });
  const color=$derived(widget.settings.calendars?.find(c=>c.id===next?.event.calendarId&&(c.connection||'')===(next?.event.connectionId||''))?.color||'#ffffff');
  onMount(()=>{const timer=setInterval(()=>now=new Date(),30000);return()=>clearInterval(timer);});
  $effect(()=>{
    const {settings,mode:requestMode}=JSON.parse(request),client=requestMode==='editor'?editorPB:displayPB,key=`next-event:${instance}`;
    let disposed=false,timer:ReturnType<typeof setTimeout>;data=null;failed=false;
    if(!settings.calendars?.length)return;
    async function refresh(){
      try{const result=await client.send<CalendarData>(requestMode==='editor'?'/api/frame/calendar-preview':'/api/frame/preset-calendar',{method:requestMode==='editor'?'POST':'GET',...(requestMode==='editor'?{body:settings}:{}),requestKey:key});if(!disposed){data=result;failed=false;}}
      catch{if(!disposed){failed=true;if(!data?.fetchedAt||Date.now()-data.fetchedAt>21600000)data={status:'error',events:[]};}}
      finally{if(!disposed){now=new Date();timer=setTimeout(refresh,60000);}}
    }
    void refresh();return()=>{disposed=true;clearTimeout(timer);client.cancelRequest(key);};
  });
</script>
<section class="next-event" aria-label="Next event">
  <h2>Next event</h2>
  {#if viewState==='ready'}
    {#if next}<div class="event-title"><span class="marker" style:background={color}></span><h3>{next.event.title}</h3></div><p>{when} · {eventRange(next.event,zone)}</p>
    {:else}<p class="empty">No upcoming events in the next 7 days.</p>{/if}
    {#if data?.stale||failed}<p class="cache-status">Saved calendar · update unavailable</p>{/if}
    {#if data?.truncated}<p class="cache-status">Some events omitted</p>{/if}
  {:else}<p class="empty" role="status">{message}</p>{/if}
</section>
<style>
  .next-event{width:calc(var(--hu)*36);text-align:var(--overlay-align,left);color:#fff;font-size:calc(var(--hu)*1.6);line-height:1.4;border-top:1px solid #c0d0d9;padding-top:.65em}
  .event-title{justify-content:var(--overlay-justify,flex-start)}
  h2{font-size:.85em;font-weight:600;color:#e0e8eb;margin:0 0 .4em}.event-title{display:flex;align-items:baseline;gap:.4em}.marker{width:.35em;height:.35em;border-radius:50%;flex:none;box-shadow:0 0 0 1px #fff}h3{font-size:1.3em;font-weight:650;line-height:1.25;margin:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}p{font-size:.8em;color:#e0e8eb;margin:.5em 0 0}.empty{font-size:.95em;color:#fff;margin:0}.cache-status{font-size:.7em}
</style>
