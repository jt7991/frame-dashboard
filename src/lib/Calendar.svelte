<script lang="ts">
  import {editorPB,displayPB} from './pb';
  import type {Widget} from './layout';
  import {calendarDays,onDay,eventTime,dayLabel,type CalendarData} from './calendar';
  let {widget,mode='display',eink=false}:{widget:Widget;mode?:'editor'|'display';eink?:boolean}=$props();
  const instance=$props.id();
  let data=$state<CalendarData|null>(null),now=$state(new Date()),failed=$state(false);
  const request=$derived(JSON.stringify({settings:widget.settings,id:widget.id,mode}));
  const zone=$derived.by(()=>{try{new Intl.DateTimeFormat('en',{timeZone:widget.settings.timezone});return widget.settings.timezone||'UTC';}catch{return 'UTC';}});
  const days=$derived(calendarDays(now,zone,widget.settings.calendarView||'agenda'));
  const groups=$derived(days.map(day=>({day,events:(data?.events||[]).filter(e=>onDay(e,day,zone)).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||a.start.localeCompare(b.start))})));
  const visibleGroups=$derived(widget.settings.calendarView==='agenda'?groups.filter(g=>g.events.length).slice(0,Math.max(1,Math.floor(widget.h/2))):groups);
  const perDay=$derived(widget.settings.calendarView==='week'?widget.h<4?1:3:widget.h<3?1:widget.settings.calendarView==='day'?6:2);
  const hiddenDays=$derived(widget.settings.calendarView==='agenda'?groups.filter(g=>g.events.length).length-visibleGroups.length:0);
  const configured=$derived(Boolean(widget.settings.calendars?.length));
  const viewState=$derived(!configured?'setup':data?.status||'loading');
  const message=$derived(viewState==='setup'?'Choose calendars in widget settings.':viewState==='disconnected'?'Connect Google Calendar in Integrations.':viewState==='reconnect'?'Reconnect Google Calendar in Integrations.':viewState==='loading'?'Loading calendar…':'Calendar unavailable. Retrying automatically.');
  $effect(()=>{
    const {settings,id,mode:requestMode}=JSON.parse(request),client=requestMode==='editor'?editorPB:displayPB,key=`calendar:${instance}:${id}`;
    let disposed=false,timer:ReturnType<typeof setTimeout>;data=null;failed=false;
    if(!settings.calendars?.length)return;
    async function refresh(){
      try{const next=await client.send<CalendarData>(requestMode==='editor'?'/api/frame/calendar-preview':`/api/frame/calendar/${encodeURIComponent(id)}`,{method:requestMode==='editor'?'POST':'GET',...(requestMode==='editor'?{body:settings}:{}),requestKey:key});if(!disposed){data=next;failed=false;}}
      catch{if(!disposed){failed=true;if(!data?.fetchedAt||Date.now()-data.fetchedAt>21600000)data={status:'error',events:[]};}}
      finally{if(!disposed){now=new Date();timer=setTimeout(refresh,60000);}}
    }
    void refresh();return()=>{disposed=true;clearTimeout(timer);client.cancelRequest(key);};
  });
</script>
<div class="calendar" class:eink class:week={widget.settings.calendarView==='week'} class:compact={widget.h<3} aria-label={widget.settings.title}>
  <header><h2>{widget.settings.title}</h2><span>{widget.settings.calendarView==='day'?'Today':widget.settings.calendarView==='week'?'This week':'Next 7 days'} · {zone}</span></header>
  {#if viewState==='ready'}
    <div class="calendar-days">
      {#each visibleGroups as group}
        {#if widget.settings.calendarView!=='agenda'||group.events.length}
          <section><h3>{dayLabel(group.day)}</h3>
            {#each group.events.slice(0,perDay) as event (event.calendarId+event.id)}
              <div class="calendar-event"><span class="calendar-dot" style:background={eink?'#000000':widget.settings.calendars?.find(c=>c.id===event.calendarId)?.color||'#8465b0'}></span><div><strong>{event.title}</strong><span>{eventTime(event,zone)}</span></div></div>
            {:else}<p class="calendar-empty">No events</p>{/each}
            {#if group.events.length>perDay}<p class="calendar-more">+{group.events.length-perDay} more</p>{/if}
          </section>
        {/if}
      {/each}
      {#if widget.settings.calendarView==='agenda'&&!groups.some(g=>g.events.length)}<p class="calendar-empty">No events in the next 7 days.</p>{/if}
    </div>
    <footer>{data?.stale||failed?'Saved calendar · update unavailable':'Google Calendar'}{data?.truncated?' · some events omitted':''}{hiddenDays?` · ${hiddenDays} more days`:''}</footer>
  {:else}<p class="calendar-status" role="status">{message}</p>{/if}
</div>
<style>
  .calendar{width:100%;height:100%;min-height:0;display:flex;flex-direction:column;gap:.6em;padding:1.1em;color:var(--screen-fg);background:var(--screen-surface);border-radius:inherit;font-size:clamp(12px,3cqw,28px);line-height:1.35;overflow:hidden}.week{font-size:clamp(10px,1.4cqw,24px)}
  header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.3em 1em}.calendar h2{margin:0;font-size:1.4em;font-weight:650}header>span,footer{font-size:.8em}h3{margin:.3em 0 .5em;font-size:1em;font-weight:650}
  .calendar-days{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:.6em}.calendar-days section{border-top:1px solid currentColor;padding-top:.3em}.week .calendar-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.65em}.week h3{font-size:.85em}.calendar-event{display:flex;align-items:baseline;gap:.45em;margin:.5em 0;min-width:0}.calendar-dot{width:.5em;height:.5em;border-radius:50%;flex:none}.calendar-event>div{min-width:0}.calendar-event strong{display:block;font-weight:600;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.calendar-event span:not(.calendar-dot){font-size:.85em}.calendar-empty,.calendar-more{margin:.5em 0;font-size:.9em}.calendar-status{margin:auto 0;max-width:36ch;line-height:1.6}.compact{font-size:clamp(10px,1cqw,20px)}.compact header>span{display:none}.eink{font-size:16px;padding:0;color:#000;background:#fff}.eink footer{font-size:11px}.eink h2{font-size:20px}.eink .calendar-dot{border-radius:0}
</style>
