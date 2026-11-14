<script lang="ts">
  import {tick} from 'svelte';
  import {editorPB,displayPB} from './pb';
  import type {Widget} from './layout';
  import {calendarDays,civilDay,eventsForDay,eventTime,eventRange,fittingEventCount,dayLabel,type CalendarData,type CalendarEvent} from './calendar';
  let {widget,mode='display',eink=false,photo=false,preset=false}:{widget:Widget;mode?:'editor'|'display';eink?:boolean;photo?:boolean;preset?:boolean}=$props();
  const instance=$props.id();
  let data=$state<CalendarData|null>(null),now=$state(new Date()),failed=$state(false);
  let selectedDay=$state<string|null>(null),deadline=$state(0),element:HTMLDivElement;
  let dayList=$state<HTMLDivElement|null>(null),visibleCount=$state(0);
  const request=$derived(JSON.stringify({settings:widget.settings,id:widget.id,mode,preset}));
  const zone=$derived.by(()=>{try{new Intl.DateTimeFormat('en',{timeZone:widget.settings.timezone});return widget.settings.timezone||'UTC';}catch{return 'UTC';}});
  const days=$derived(calendarDays(now,zone,widget.settings.calendarView||'agenda'));
  const groups=$derived(days.map(day=>({day,events:eventsForDay(data?.events||[],day,zone)})));
  const detailDay=$derived(!eink?(selectedDay||(widget.settings.calendarView==='day'?days[0]:null)):null);
  const detailEvents=$derived(groups.find(g=>g.day===detailDay)?.events||[]);
  const photoLayout=$derived(!photo||eink||detailDay?'columns':widget.settings.photoLayout==='stack'||widget.settings.photoLayout==='frost'||widget.settings.photoLayout==='card'?widget.settings.photoLayout:'columns');
  const todayKey=$derived(civilDay(now,zone));
  const cardToday=$derived(groups.find(g=>g.day===todayKey)||groups[0]);
  const cardUpcoming=$derived.by(()=>{const rows:{day:string;event:CalendarEvent}[]=[];for(const group of groups){if(group.day<=cardToday.day)continue;for(const event of group.events){rows.push({day:group.day,event});if(rows.length>=4)return rows;}}return rows;});
  const visibleGroups=$derived(widget.settings.calendarView==='agenda'&&!photo?groups.filter(g=>g.events.length).slice(0,Math.max(1,Math.floor(widget.h/2))):groups);
  const perDay=$derived(photo&&photoLayout==='stack'?1:photo&&photoLayout==='frost'?2:widget.settings.calendarView==='week'?widget.h<4?1:3:photo?3:widget.h<3?1:widget.settings.calendarView==='day'?6:2);
  const hiddenDays=$derived(widget.settings.calendarView==='agenda'&&!photo?groups.filter(g=>g.events.length).length-visibleGroups.length:0);
  const configured=$derived(Boolean(widget.settings.calendars?.length));
  const viewState=$derived(!configured?'setup':data?.status||'loading');
  const message=$derived(viewState==='setup'?preset?'Choose calendars in View settings.':'Choose calendars in widget settings.':viewState==='disconnected'?'Connect Google Calendar in Integrations.':viewState==='reconnect'?'Reconnect Google Calendar in Integrations.':viewState==='loading'?'Loading calendar…':'Calendar unavailable. Retrying automatically.');
  async function openDay(day:string){selectedDay=day;deadline=Date.now()+300000;await tick();element.querySelector<HTMLButtonElement>('[data-calendar-back]')?.focus({preventScroll:true});}
  async function back(){const day=selectedDay;selectedDay=null;deadline=0;await tick();element.querySelector<HTMLButtonElement>(`[data-calendar-day="${day}"]`)?.focus({preventScroll:true});}
  function activity(){if(selectedDay)deadline=Date.now()+300000;}
  $effect(()=>{
    const list=dayList,events=detailEvents;
    if(!list||!events)return;
    let disposed=false;
    function measure(){
      if(disposed||!list)return;
      const top=list.getBoundingClientRect().top;
      const bottoms=[...list.querySelectorAll<HTMLElement>('.calendar-day-entry')].map(el=>el.getBoundingClientRect().bottom-top);
      visibleCount=fittingEventCount(bottoms,list.clientHeight,list.querySelector<HTMLElement>('[data-day-overflow]')?.offsetHeight||0);
    }
    const observer=new ResizeObserver(measure);observer.observe(list);
    void tick().then(()=>{if(disposed)return;list.querySelectorAll('.calendar-day-entry').forEach(el=>observer.observe(el));measure();});
    return()=>{disposed=true;observer.disconnect();};
  });
  $effect(()=>{if(selectedDay&&deadline){const timer=setTimeout(()=>void back(),Math.max(0,deadline-Date.now()));return()=>clearTimeout(timer);}});
  $effect(()=>{if(selectedDay&&!days.includes(selectedDay)){selectedDay=null;deadline=0;}});
  $effect(()=>{
    const {settings,id,mode:requestMode,preset:requestPreset}=JSON.parse(request),client=requestMode==='editor'?editorPB:displayPB,key=`calendar:${instance}:${id}`;
    let disposed=false,timer:ReturnType<typeof setTimeout>;data=null;failed=false;selectedDay=null;deadline=0;
    if(!settings.calendars?.length)return;
    async function refresh(){
      try{const next=await client.send<CalendarData>(requestMode==='editor'?'/api/frame/calendar-preview':requestPreset?'/api/frame/preset-calendar':`/api/frame/calendar/${encodeURIComponent(id)}`,{method:requestMode==='editor'?'POST':'GET',...(requestMode==='editor'?{body:settings}:{}),requestKey:key});if(!disposed){data=next;failed=false;}}
      catch{if(!disposed){failed=true;if(!data?.fetchedAt||Date.now()-data.fetchedAt>21600000)data={status:'error',events:[]};}}
      finally{if(!disposed){now=new Date();timer=setTimeout(refresh,60000);}}
    }
    void refresh();return()=>{disposed=true;clearTimeout(timer);client.cancelRequest(key);};
  });
</script>
<svelte:window onpointerdown={activity} onkeydown={activity}/>
{#snippet entry(event:CalendarEvent,full=false)}
  <div class="calendar-event"><span class="calendar-dot" style:background={eink?'#000000':widget.settings.calendars?.find(c=>c.id===event.calendarId&&(c.connection||'')===(event.connectionId||''))?.color||'#8465b0'}></span><div><strong>{event.title}</strong><span>{full?eventRange(event,zone):eventTime(event,zone)}</span></div></div>
{/snippet}
<div class="calendar" bind:this={element} class:eink class:photo class:week={widget.settings.calendarView==='week'&&!detailDay} class:seven-days={photo&&!detailDay&&photoLayout==='columns'} class:layout-stack={photoLayout==='stack'} class:layout-frost={photoLayout==='frost'} class:layout-card={photoLayout==='card'} class:day={Boolean(detailDay)||widget.settings.calendarView==='day'} class:day-detail={Boolean(detailDay)} class:compact={widget.h<3&&!detailDay} aria-label={widget.settings.title}>
  <header>{#if selectedDay}<button type="button" class="calendar-back" data-calendar-back onclick={back}>Back</button>{/if}<h2>{detailDay?dayLabel(detailDay):widget.settings.title}</h2><span>{detailDay?'Full day':widget.settings.calendarView==='day'?'Today':widget.settings.calendarView==='week'?'This week':'Next 7 days'} · {zone}</span></header>
  {#if viewState==='ready'}
    {#if photo&&!detailDay&&widget.settings.calendarView==='agenda'&&!groups.some(g=>g.events.length)}<p class="calendar-summary">No events in the next 7 days.</p>{/if}
    {#if detailDay}
      <div class="calendar-days calendar-day-list" class:many={detailEvents.length>5} bind:this={dayList} role="region" aria-label={`${dayLabel(detailDay)} full agenda`}>
        {#each detailEvents as event,i (JSON.stringify([event.connectionId,event.calendarId,event.id]))}<div class="calendar-day-entry" class:omitted={i>=visibleCount} aria-hidden={i>=visibleCount}>{@render entry(event,true)}</div>{:else}<p class="calendar-empty">No events</p>{/each}
        <p class="calendar-overflow" data-day-overflow class:omitted={visibleCount>=detailEvents.length} aria-hidden={visibleCount>=detailEvents.length}>+{detailEvents.length-visibleCount} more</p>
      </div>
    {:else if photoLayout==='card'}
    <div class="calendar-days">
      <section class="card-today"><h3><button type="button" class="calendar-day-button" data-calendar-day={cardToday.day} aria-label={`Show agenda for ${dayLabel(cardToday.day)}`} onclick={()=>openDay(cardToday.day)}>{dayLabel(cardToday.day)}</button></h3>
        {#each cardToday.events.slice(0,3) as event (JSON.stringify([event.connectionId,event.calendarId,event.id]))}{@render entry(event)}{:else}<p class="calendar-empty">No events</p>{/each}
        {#if cardToday.events.length>3}<button type="button" class="calendar-more" aria-label={`Show all ${cardToday.events.length} events for ${dayLabel(cardToday.day)}`} onclick={()=>openDay(cardToday.day)}>+{cardToday.events.length-3} more</button>{/if}
      </section>
      {#if cardUpcoming.length}<section class="card-upcoming" aria-label="Coming up"><h3>Coming up</h3>
        {#each cardUpcoming as item (JSON.stringify([item.day,item.event.connectionId,item.event.calendarId,item.event.id]))}<div class="card-upcoming-row"><button type="button" class="calendar-day-button" data-calendar-day={item.day} aria-label={`Show agenda for ${dayLabel(item.day)}`} onclick={()=>openDay(item.day)}>{dayLabel(item.day)}</button>{@render entry(item.event)}</div>{/each}
      </section>{/if}
    </div>
    {:else}
    <div class="calendar-days">
      {#each visibleGroups as group}
        {#if photo||widget.settings.calendarView!=='agenda'||group.events.length}
          <section><h3>{#if !eink}<button type="button" class="calendar-day-button" data-calendar-day={group.day} aria-label={`Show agenda for ${dayLabel(group.day)}`} onclick={()=>openDay(group.day)}>{dayLabel(group.day)}</button>{:else}{dayLabel(group.day)}{/if}</h3>
            <div class="calendar-day-events">
            {#each group.events.slice(0,perDay) as event (JSON.stringify([event.connectionId,event.calendarId,event.id]))}
              {@render entry(event)}
            {:else}<p class="calendar-empty">No events</p>{/each}
            {#if group.events.length>perDay}{#if eink}<p class="calendar-more">+{group.events.length-perDay} more</p>{:else}<button type="button" class="calendar-more" aria-label={`Show all ${group.events.length} events for ${dayLabel(group.day)}`} onclick={()=>openDay(group.day)}>+{group.events.length-perDay} more</button>{/if}{/if}
            </div>
          </section>
        {/if}
      {/each}
      {#if !photo&&widget.settings.calendarView==='agenda'&&!groups.some(g=>g.events.length)}<p class="calendar-empty">No events in the next 7 days.</p>{/if}
    </div>
    {/if}
    <footer>{data?.stale||failed?'Saved calendar · update unavailable':'Google Calendar'}{data?.truncated?' · some events omitted':''}{hiddenDays?` · ${hiddenDays} more days`:''}{#if !eink&&!detailDay} · Select a day for full agenda{/if}</footer>
  {:else}<p class="calendar-status" role="status">{message}</p>{/if}
</div>
<style>
  .calendar{width:100%;height:100%;min-height:0;display:flex;flex-direction:column;gap:.6em;padding:1.1em;color:var(--screen-fg);background:var(--screen-surface);border-radius:inherit;font-size:clamp(12px,3cqw,28px);line-height:1.35;overflow:hidden}.week{font-size:clamp(10px,1.4cqw,24px)}
  header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.3em 1em}.calendar h2{margin:0;font-size:1.4em;font-weight:650}header>span,footer{font-size:.8em}h3{margin:.3em 0 .5em;font-size:1em;font-weight:650}
  .calendar-days{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:.6em}.calendar-days section{border-top:1px solid currentColor;padding-top:.3em}.week .calendar-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.65em}.week h3{font-size:.85em}.calendar-event{display:flex;align-items:baseline;gap:.45em;margin:.5em 0;min-width:0}.calendar-dot{width:.5em;height:.5em;border-radius:50%;flex:none}.calendar-event>div{min-width:0}.calendar-event strong{display:block;font-weight:600;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.calendar-event span:not(.calendar-dot){font-size:.85em}.calendar-empty,.calendar-more{margin:.5em 0;font-size:.9em}.calendar-status{margin:auto 0;max-width:36ch;line-height:1.6}.compact{font-size:clamp(10px,1cqw,20px)}.compact header>span{display:none}.eink{font-size:16px;padding:0;color:#000;background:#fff}.eink footer{font-size:11px}.eink h2{font-size:20px}.eink .calendar-dot{border-radius:0}
  .photo{padding:0;background:transparent;color:#fff;gap:calc(var(--hu)*1.7);font-size:calc(var(--hu)*1.7);line-height:1.4;border-radius:0}
  .photo header{align-items:center;gap:calc(var(--hu)*1) calc(var(--hu)*2)}
  .photo h2{font-size:calc(var(--hu)*3);font-weight:700;letter-spacing:-.025em;line-height:1.2}
  .photo header>span,.photo footer{font-size:calc(var(--hu)*1.25);color:#e0e8eb}
  .photo .calendar-days{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:calc(var(--hu)*2.5)}
  .photo .calendar-days section{border-color:#c0d0d9;padding-top:calc(var(--hu)*.7)}
  .photo h3{font-size:calc(var(--hu)*1.7);margin:0 0 calc(var(--hu)*1.1)}
  .photo .calendar-event{align-items:baseline;gap:calc(var(--hu)*.55);margin:0 0 calc(var(--hu)*1.1)}
  .photo .calendar-dot{box-shadow:0 0 0 1px #fff}
  .photo .calendar-event span:not(.calendar-dot){color:#e0e8eb}
  .photo .calendar-empty{grid-column:1/-1;margin:calc(var(--hu)*.6) 0;font-size:calc(var(--hu)*1.7)}
  .photo .calendar-status{font-size:calc(var(--hu)*2);max-width:48ch;margin:auto 0}
  .photo.seven-days{font-size:calc(var(--hu)*1.35)}
  .photo.seven-days .calendar-days{grid-template-columns:repeat(7,minmax(0,1fr));gap:calc(var(--hu)*1.5)}
  .photo.seven-days h3{font-size:calc(var(--hu)*1.3)}
  .photo.seven-days .calendar-empty{font-size:calc(var(--hu)*1.35)}
  .photo.day .calendar-days{display:block}
  .photo.day section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 calc(var(--hu)*3)}
  .photo.day h3{grid-column:1/-1}
  .calendar-summary{margin:0;font-size:.9em}
  .calendar button{font:inherit;color:inherit;background:transparent;cursor:pointer}
  .calendar-day-button{display:block;border:0;border-radius:0;margin:0;padding:.2em 0;text-align:left;font-weight:inherit;line-height:1.4;min-height:0}
  button.calendar-more{border:0;border-radius:0;padding:.15em 0;margin:.5em 0;font-size:.9em;text-decoration:underline;text-underline-offset:.2em;min-height:0}
  .calendar-day-button:hover{text-decoration:underline;text-underline-offset:.2em}
  .calendar-back{border:1px solid currentColor;border-radius:4px;padding:.35em .75em;font-size:.85em;min-height:0}
  .calendar button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
  .day-detail .calendar-day-list{display:block;position:relative;overflow:hidden}
  .calendar-day-entry.omitted,.calendar-overflow.omitted{visibility:hidden}
  .calendar-overflow{position:absolute;bottom:0;left:0;right:0;margin:0;padding:.3em 0;font-size:.9em}
  .photo.day-detail .calendar-day-list.many{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:max-content;align-content:start;gap:0 calc(var(--hu)*3)}
  .day-detail .calendar-event{margin:0;padding:.65em 0;border-bottom:1px solid currentColor;align-items:baseline}
  .day-detail .calendar-event strong{display:block;-webkit-line-clamp:unset;line-clamp:unset;overflow:visible}
  .photo.day-detail .calendar-event>div{flex:1;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:1em;align-items:baseline}
  .calendar-day-events{display:contents}
  .photo.layout-stack,.photo.layout-frost,.photo.layout-card{font-size:calc(var(--hu)*1.7)}
  .photo.layout-stack .calendar-event>div,.photo.layout-frost .calendar-event>div,.photo.layout-card .calendar-event>div{display:flex;gap:.55em;align-items:baseline;min-width:0}
  .photo.layout-stack .calendar-event span:not(.calendar-dot),.photo.layout-frost .calendar-event span:not(.calendar-dot),.photo.layout-card .calendar-event span:not(.calendar-dot){order:-1;flex:none;color:inherit}
  .photo.layout-stack .calendar-event strong,.photo.layout-frost .calendar-event strong,.photo.layout-card .calendar-event strong{display:block;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;-webkit-line-clamp:unset;line-clamp:unset;-webkit-box-orient:unset}
  .photo.layout-stack{gap:calc(var(--hu)*.5)}
  .photo.layout-stack h2{font-size:calc(var(--hu)*2.2)}
  .photo.layout-stack header,.photo.layout-stack footer,.photo.layout-stack .calendar-days section{width:min(100%,calc(var(--hu)*68));box-sizing:border-box;background:rgba(9,22,31,.84);border:0;border-radius:calc(var(--hu)*.7)}
  .photo.layout-stack header,.photo.layout-stack footer{padding:calc(var(--hu)*.45) calc(var(--hu)*1.2)}
  .photo.layout-stack .calendar-days{display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--hu)*.4)}
  .photo.layout-stack .calendar-days section{display:grid;grid-template-columns:calc(var(--hu)*12) minmax(0,1fr);gap:0 calc(var(--hu)*1);align-items:center;padding:calc(var(--hu)*.4) calc(var(--hu)*1.2)}
  .photo.layout-stack h3{margin:0}
  .photo.layout-stack .calendar-day-events{display:flex;flex-direction:row;align-items:baseline;min-width:0;gap:calc(var(--hu)*.8)}
  .photo.layout-stack .calendar-event{flex:1;min-width:0}
  .photo.layout-stack .calendar-event,.photo.layout-stack .calendar-empty,.photo.layout-stack .calendar-more{margin:0}
  .photo.layout-stack button.calendar-more{flex:none;white-space:nowrap}
  .photo.layout-stack .calendar-empty{grid-column:auto;font-size:1em}
  .photo.layout-frost{color:#173746;background:rgba(247,250,249,.84);backdrop-filter:blur(18px) saturate(1.15);-webkit-backdrop-filter:blur(18px) saturate(1.15);border-radius:calc(var(--hu)*1.3);padding:calc(var(--hu)*1) calc(var(--hu)*1.8) calc(var(--hu)*.8);box-sizing:border-box;font-size:calc(var(--hu)*1.4);line-height:1.25;gap:calc(var(--hu)*.35)}
  .photo.layout-frost h2{font-size:calc(var(--hu)*2.1)}
  .photo.layout-frost h3{margin:0 0 calc(var(--hu)*.2);font-size:calc(var(--hu)*1.35)}
  .photo.layout-frost header>span,.photo.layout-frost footer,.photo.layout-frost .calendar-event span:not(.calendar-dot){color:#3d555c}
  .photo.layout-frost .calendar-dot{box-shadow:0 0 0 1px rgba(23,55,70,.35)}
  .photo.layout-frost .calendar-days{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:calc(var(--hu)*.35) calc(var(--hu)*2.2);align-content:start}
  .photo.layout-frost .calendar-days section{border:0;border-top:1px solid rgba(23,55,70,.22);padding-top:calc(var(--hu)*.3);min-width:0}
  .photo.layout-frost .calendar-empty{grid-column:auto;margin:0;font-size:1em}
  .photo.layout-frost .calendar-event,.photo.layout-frost button.calendar-more{margin:0 0 calc(var(--hu)*.2)}
  .photo.layout-card{position:absolute;left:0;bottom:0;width:min(100%,calc(var(--hu)*48));height:auto;max-height:100%;background:rgba(9,22,31,.88);border-radius:calc(var(--hu)*1.2);padding:calc(var(--hu)*1.5) calc(var(--hu)*1.7);box-sizing:border-box}
  .photo.layout-card header>span{display:none}
  .photo.layout-card .calendar-days{display:flex;flex-direction:column;gap:calc(var(--hu)*.8)}
  .photo.layout-card section{border:0;padding:0}
  .photo.layout-card h3{margin:0 0 calc(var(--hu)*.45)}
  .photo.layout-card .card-upcoming h3{margin-top:calc(var(--hu)*.5);font-size:calc(var(--hu)*1.35);letter-spacing:.04em;text-transform:uppercase}
  .photo.layout-card .calendar-event,.photo.layout-card .calendar-empty,.photo.layout-card .calendar-more{margin:0 0 calc(var(--hu)*.4)}
  .photo.layout-card .calendar-empty{grid-column:auto;font-size:1em}
  .card-upcoming-row{display:grid;grid-template-columns:calc(var(--hu)*9.5) minmax(0,1fr);gap:calc(var(--hu)*.6);align-items:baseline}
  .card-upcoming-row .calendar-day-button{font-size:.85em;padding:0}
  .card-upcoming-row .calendar-event{margin:0}
</style>
