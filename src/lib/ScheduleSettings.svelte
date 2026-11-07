<script lang="ts">
  import {onMount} from 'svelte';
  import {surfaceClock,type Layout} from './layout';
  import {newSchedule,dayNames,weekDays,dayTimeline,scheduleAt,scheduleTime,scheduleProblems,screenNames,formatMinute,minutes} from './schedule';
  import ScreenPicker from './ScreenPicker.svelte';
  import Icon from './Icon.svelte';
  let {layout=$bindable(),oncustomize}:{layout:Layout;oncustomize:()=>void}=$props();
  let day=$state(1),time=$state('06:00'),ready=$state(false);
  const schedule=$derived(layout.schedule);
  const enabled=$derived(Boolean(schedule?.enabled));
  const timezone=$derived(surfaceClock(layout).timezone || 'Display local time');
  const zoneHint=$derived(surfaceClock(layout).timezone?'Uses your shared clock settings':`Preview uses ${Intl.DateTimeFormat().resolvedOptions().timeZone}; playback uses the frame’s timezone`);
  const problems=$derived(schedule?scheduleProblems(schedule):[]);
  const segments=$derived(schedule?dayTimeline(schedule,day):[]);
  const preview=$derived(schedule&&Number.isFinite(minutes(time))?scheduleAt(schedule,day,minutes(time)):null);
  onMount(()=>{const current=scheduleTime(new Date(),surfaceClock(layout).timezone || '');day=current.day;time=`${String(Math.floor(current.minute/60)).padStart(2,'0')}:${String(current.minute%60).padStart(2,'0')}`;ready=true;});
  function toggle(){if(!layout.schedule)layout.schedule=newSchedule(layout);else layout.schedule.enabled=!layout.schedule.enabled;}
  function add(){
    if(!schedule)return;
    // Start the next block at the previous one's end for quick adjacent windows.
    const start=schedule.windows.at(-1)?.end || '05:00',end=(minutes(start)+60)%1440;
    schedule.windows.push({id:crypto.randomUUID(),days:[...weekDays],start,end:`${String(Math.floor(end/60)).padStart(2,'0')}:${String(end%60).padStart(2,'0')}`,screens:['everyday']});
  }
</script>
<section class="schedule-page">
  <header class="page-heading"><h1>Screen schedule</h1>{#if layout.theme.kind!=='eink'}<label class="enable"><input type="checkbox" checked={enabled} onchange={toggle}/> Enable schedule</label>{/if}</header>
  {#if layout.theme.kind==='eink'}<p class="notice">Schedules are available on color displays. E-ink panels keep their published widget layout.</p>
  {:else if !schedule}<div class="start"><Icon name="schedule" size={32}/><h2>No schedule configured</h2><p>Choose a default rotation and add time blocks for specific screens.</p><button class="primary" onclick={toggle}>Create schedule</button><p class="hint">Publish to apply changes to connected displays.</p></div>
  {:else}
    {#if !enabled}<p class="notice">Scheduling is paused. Your settings are kept; the frame uses the layout selected in Layout after you publish.</p>{/if}
    <div class="schedule-grid">
      <div class="rules">
        <section class="usual"><div class="section-heading"><div><h2>Default rotation</h2><p>Used outside scheduled time blocks.</p></div></div><ScreenPicker bind:screens={schedule.rotation} label="Screens in rotation"/><label class="pace">Change screen every <select aria-label="Schedule rotation interval" bind:value={schedule.interval}>{#each [...new Set([15,30,60,120,300,600,900,1800,3600,schedule.interval])].sort((a,b)=>a-b) as value}<option {value}>{value<60?`${value} seconds`:`${value/60} minute${value===60?'':'s'}`}</option>{/each}</select></label></section>
        <section class="blocks"><div class="section-heading"><div><h2>Time blocks</h2><p>Show selected screens at specific times.</p></div><button onclick={add} disabled={schedule.windows.length>=32}><Icon name="plus" size={16}/> Add time block</button></div>
          {#each schedule.windows as block,index (block.id)}<section class="block" aria-label={`Time block ${index+1}`}>
            <div class="block-heading"><h3>{formatMinute(minutes(block.start))} – {formatMinute(minutes(block.end))}{#if block.end<block.start}<span>Next day</span>{/if}</h3><button class="quiet remove" onclick={()=>schedule.windows=schedule.windows.filter(w=>w.id!==block.id)} aria-label={`Remove time block ${index+1}`}><Icon name="trash" size={16}/> Remove</button></div>
            <div class="times"><label>From<input type="time" aria-label={`Block ${index+1} start`} bind:value={block.start} required/></label><label>Until<input type="time" aria-label={`Block ${index+1} end`} bind:value={block.end} required/></label></div>
            <fieldset class="days"><legend>Repeat on</legend><div>{#each weekDays as value}<button class:selected={block.days.includes(value)} aria-label={`${dayNames[value]} for block ${index+1}`} aria-pressed={block.days.includes(value)} onclick={()=>block.days=block.days.includes(value)?block.days.filter(d=>d!==value):[...block.days,value]}>{dayNames[value].slice(0,3)}</button>{/each}</div><div class="presets">{#each [{label:'Every day',days:weekDays},{label:'Weekdays',days:[1,2,3,4,5]},{label:'Weekends',days:[6,0]}] as preset}<button class="quiet" onclick={()=>block.days=[...preset.days]}>{preset.label}</button>{/each}</div></fieldset>
            <ScreenPicker bind:screens={block.screens} label="Show these screens"/>
            <p class="hint">{block.screens.length===1?'Shown for the entire block.':'Uses the rotation interval above.'} {block.end<block.start?'The selected days are when this block starts.':''}</p>
          </section>{:else}<p class="empty-blocks">No time blocks. The default rotation runs all day.</p>{/each}
        </section>
      </div>
      <aside class="day-ahead" aria-label="Schedule preview"><h2>Schedule preview</h2><p class="zone"><Icon name="clock" size={15}/>{timezone}<span>{zoneHint}</span></p>
        <div class="preview-controls"><label>Day<select aria-label="Preview day" bind:value={day}>{#each weekDays as value}<option {value}>{dayNames[value]}</option>{/each}</select></label><label>Time<input type="time" aria-label="Preview time" bind:value={time}/></label></div>
        {#if preview&&ready}<div class="preview-result" aria-live="polite"><span>{dayNames[day]} at {formatMinute(minutes(time))}</span><strong>{screenNames(preview.screens) || 'Choose a screen'}</strong><p>{preview.window?'Scheduled block':'Default rotation'}{preview.screens.length>1?` · ${schedule.interval} seconds per screen`:''}{!enabled?' · paused':''}</p></div>{/if}
        <ol class="timeline">{#each segments as segment}<li class:override={segment.key!=='usual'}><div class="timeline-time">{formatMinute(segment.start)} <span>– {formatMinute(segment.end)}</span></div><strong>{screenNames(segment.screens) || 'Choose a screen'}</strong><span class="timeline-kind">{segment.key==='usual'?'Default rotation':'Scheduled block'}</span></li>{/each}</ol>
        <button class="customize" onclick={oncustomize}>Customize screen layouts</button><p class="hint">Calendar and weather use the connections and shared preferences set up in Layout.</p>
      </aside>
    </div>
    {#if problems.length}<div class="problems" role="alert"><strong>Adjust your schedule before saving</strong><ul>{#each problems as problem}<li>{problem}</li>{/each}</ul></div>{/if}
    <p class="publish-hint"><Icon name="publish" size={16}/> Save draft to keep changes. Publish to apply them to connected displays.</p>
  {/if}
</section>
<style>
  .schedule-page { max-width:1200px;margin:0 auto;padding:36px 32px 48px; } .page-heading { display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:32px; } h1 { font-size:28px;letter-spacing:-.03em;font-weight:650;margin:0 0 8px; } h2 { font-size:18px;letter-spacing:-.02em;margin:0 0 8px;font-weight:650; } h3 { font-size:16px;margin:0;font-weight:600;font-variant-numeric:tabular-nums; } p { font-size:13px;line-height:1.7;color:var(--muted);margin:0; } .enable { display:flex;align-items:center;gap:10px;font-size:13px;white-space:nowrap;min-height:44px; }
  .start { padding:52px 24px;background:var(--panel);text-align:center; } .start :global(svg) { color:var(--accent);margin-bottom:16px; } .start p { max-width:54ch;margin:0 auto 24px; } .start .hint { margin:12px auto 0; } .start h2 { font-size:22px; }
  .schedule-grid { display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:36px;align-items:start; } .rules { min-width:0; } .usual { padding-bottom:28px;border-bottom:1px solid var(--line); } .section-heading { display:flex;align-items:start;justify-content:space-between;gap:16px;margin-bottom:20px; } .section-heading button { flex:none; } .section-heading p { max-width:53ch; } .blocks { padding-top:28px; } .pace { display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:20px;font-size:13px; } .pace select { min-width:140px; }
  .block { padding:24px 0;border-bottom:1px solid var(--line); } .block:first-of-type { padding-top:0; } .block-heading { display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px; } .block-heading h3 span { display:block;font-size:12px;font-weight:400;color:var(--muted);margin-top:4px; } .remove { padding:8px; } .times { display:flex;gap:16px;margin-bottom:20px; } label { font-size:13px; } .times label,.preview-controls label { display:grid;gap:8px;min-width:0; } .times input { width:156px;max-width:100%;font-variant-numeric:tabular-nums; } fieldset { margin:0 0 20px;padding:0;border:0;min-width:0; } legend { font-size:13px;font-weight:600;margin-bottom:8px;padding:0; } .days>div { display:flex;gap:6px;flex-wrap:wrap; } .days button { padding:8px 10px;min-height:40px; } .days .selected { color:#066f75;background:var(--accent-soft);border-color:var(--accent); } .days .presets { gap:0;margin-top:4px; } .presets button { font-size:12px;padding:8px; } .block .hint { margin-top:12px; } .empty-blocks { padding:20px 0; }
  .day-ahead { padding:24px;background:var(--panel);border:1px solid var(--line);border-radius:8px; } .zone { display:flex;align-items:center;gap:6px;flex-wrap:wrap;overflow-wrap:anywhere;margin-bottom:24px;font-size:12px; } .zone span { flex-basis:100%;padding-left:21px; } .preview-controls { display:grid;grid-template-columns:1fr 1fr;gap:12px; } .preview-controls select,.preview-controls input { width:100%;min-width:0; } .preview-result { background:var(--accent-soft);padding:16px;margin:16px 0 24px;border-radius:7px; } .preview-result>span { font-size:12px;color:#426562;display:block; } .preview-result strong { display:block;font-size:16px;line-height:1.5;margin:6px 0; } .preview-result p { color:#426562;font-size:12px; } .timeline { list-style:none;padding:0;margin:0; } .timeline li { position:relative;padding:0 0 24px 20px;border-left:1px solid var(--control-line);margin-left:4px; } .timeline li:last-child { padding-bottom:0; } .timeline li::before { content:'';position:absolute;left:-4px;top:6px;width:7px;height:7px;border-radius:50%;background:#91aaa7; } .timeline .override::before { background:var(--accent); } .timeline-time { font-size:12px;color:var(--ink);font-variant-numeric:tabular-nums; } .timeline-time span { color:var(--muted); } .timeline strong { display:block;font-size:13px;line-height:1.6;margin-top:4px; } .timeline-kind { font-size:12px;color:var(--muted); } .day-ahead>.hint { margin-top:20px; } .customize { margin-top:20px;width:100%; }
  .problems { padding:16px 20px;background:#fcf1ee;color:#8b2e20;margin-top:24px;border-radius:8px;font-size:13px;line-height:1.7; } .problems ul { padding-left:20px;margin-bottom:0; } .publish-hint { display:flex;align-items:center;gap:10px;border-top:1px solid var(--line);padding-top:20px;margin-top:28px;font-size:12px; }
  @media(max-width:1000px) { .schedule-grid { grid-template-columns:minmax(0,1fr) 290px;gap:24px; } .day-ahead { padding:20px; } .section-heading { flex-wrap:wrap; } }
  @media(max-width:760px) { .schedule-page { padding:24px 20px; } .page-heading { align-items:start;flex-direction:column;gap:12px;margin-bottom:24px; } .schedule-grid { grid-template-columns:1fr; } .timeline { margin-top:24px; } .day-ahead>.hint { display:none; } .preview-result { margin-bottom:0; } h1 { font-size:25px; } .days button { padding:8px;min-width:36px; } .times { gap:12px; } .times label { flex:1; } .times input { width:100%; } .block-heading { gap:8px; } .remove { font-size:12px; } .publish-hint { align-items:start; } }
</style>
