<script lang="ts">
  import {onMount} from 'svelte';
  import {surfaceClock,type Layout} from './layout';
  import {
    dayNames,weekDays,dayTimeline,scheduleAt,scheduleTime,scheduleIssues,screenChoicesFor,screenNames,
    formatMinute,minutes,editScheduleInterval,lastValidScheduleInterval,normalizeHiddenScheduleIntervals,
    type ScreenId,type ScheduleWindow,
  } from './schedule';
  import ScreenPicker from './ScreenPicker.svelte';
  import ScheduleInterval from './ScheduleInterval.svelte';
  import Icon from './Icon.svelte';
  let {layout=$bindable(),oncustomize}:{layout:Layout;oncustomize:()=>void}=$props();
  let day=$state(1),time=$state('06:00'),ready=$state(false);
  const id=$props.id();
  const schedule=$derived(layout.schedule);
  const enabled=$derived(Boolean(schedule?.enabled));
  const timezone=$derived(surfaceClock(layout).timezone || 'Display local time');
  const zoneHint=$derived(surfaceClock(layout).timezone?'Uses your shared clock settings':`Preview uses ${Intl.DateTimeFormat().resolvedOptions().timeZone}; playback uses the frame’s timezone`);
  const choices=$derived(screenChoicesFor(layout));
  const issues=$derived(schedule?scheduleIssues(schedule,choices.map(choice=>choice.id)):[]);
  const defaultIssues=$derived(issues.filter(issue=>!issue.blocks.length&&issue.field!=='interval'));
  const segments=$derived(schedule&&!issues.length?dayTimeline(schedule,day):[]);
  const preview=$derived(schedule&&!issues.length&&Number.isFinite(minutes(time))?scheduleAt(schedule,day,minutes(time)):null);
  onMount(()=>{const current=scheduleTime(new Date(),surfaceClock(layout).timezone || '');day=current.day;time=`${String(Math.floor(current.minute/60)).padStart(2,'0')}:${String(current.minute%60).padStart(2,'0')}`;ready=true;});

  function add(){
    if(!schedule)return;
    // Start the next block at the previous one's end for quick adjacent windows.
    const start=schedule.windows.at(-1)?.end || '05:00',end=(minutes(start)+60)%1440;
    const fallback=choices[0]?.id||'dashboard';
    schedule.windows.push({id:crypto.randomUUID(),days:[...weekDays],start,end:`${String(Math.floor(end/60)).padStart(2,'0')}:${String(end%60).padStart(2,'0')}`,screens:[fallback],interval:lastValidScheduleInterval(schedule)});
  }

  function changeDefaultScreens(screens:ScreenId[]){
    if(!schedule)return;
    schedule.rotation=screens;
    normalizeHiddenScheduleIntervals(schedule);
  }

  function changeBlockScreens(block:ScheduleWindow,screens:ScreenId[]){
    if(!schedule)return;
    if(block.screens.length<2&&screens.length>1)block.interval??=lastValidScheduleInterval(schedule);
    block.screens=screens;
    normalizeHiddenScheduleIntervals(schedule);
  }
</script>
<section class="schedule-page">
  <header class="page-heading"><div><h1>Screen schedule</h1><button onclick={oncustomize}><Icon name="layout" size={16}/> Customize screen layouts</button></div>{#if layout.theme.kind!=='eink'}<label class="enable"><input type="checkbox" checked={enabled} onchange={()=>{if(schedule)schedule.enabled=!schedule.enabled;}}/> Use time blocks</label>{/if}</header>
  {#if layout.theme.kind==='eink'}<p class="notice">Schedules are available on color displays. E-ink panels keep their published widget layout.</p>
  {:else if schedule}
    {#if !enabled}<p class="notice">Time blocks are paused. The default rule plays all day.</p>{/if}
    <div class="schedule-grid">
      <div class="rules">
        <section class="usual">
          <div class="section-heading"><div><h2>Default rule</h2><p>These screens play whenever no time block is active.</p></div></div>
          <ScreenPicker bind:screens={()=>schedule.rotation,changeDefaultScreens} label="Default screens" {choices}
            describedby={defaultIssues.length?`${id}-default-errors`:undefined}/>
          {#if defaultIssues.length}
            <div class="errors" id={`${id}-default-errors`} role="alert">{#each defaultIssues as issue}<p>{issue.message}</p>{/each}</div>
          {/if}
          {#if schedule.rotation.length>1}
            <ScheduleInterval label="Default loop interval (seconds)" value={schedule.interval} onvalue={value=>editScheduleInterval(schedule,value)}/>
          {/if}
        </section>
        <section class="blocks"><div class="section-heading"><div><h2>Time blocks</h2><p>Each block replaces the default on its selected days, from its start time until its end time. Blocks cannot overlap.</p></div><button onclick={add} disabled={schedule.windows.length>=32}><Icon name="plus" size={16}/> Add time block</button></div>
          {#each schedule.windows as block,index (block.id)}
            {@const blockIssues=issues.filter(issue=>issue.blocks.includes(index))}
            {@const timeErrors=blockIssues.filter(issue=>issue.field==='time')}
            {@const dayErrors=blockIssues.filter(issue=>issue.field==='days')}
            {@const screenErrors=blockIssues.filter(issue=>issue.field==='screens')}
            {@const errorId=`${id}-block-${block.id}`}
            <section class="block" aria-label={`Time block ${index+1}`}>
            <div class="block-heading"><h3>Block {index+1}<span>{formatMinute(minutes(block.start))} – {formatMinute(minutes(block.end))}{block.end<block.start?' · Next day':''}</span></h3><button class="quiet remove" onclick={()=>schedule.windows=schedule.windows.filter(w=>w.id!==block.id)} aria-label={`Remove time block ${index+1}`}><Icon name="trash" size={16}/> Remove</button></div>
            <div class="times" class:invalid={!!timeErrors.length}>
              <label>From<input type="time" aria-label={`Block ${index+1} start`} aria-invalid={!!timeErrors.length} aria-describedby={timeErrors.length?`${errorId}-time`:undefined} bind:value={block.start} required/></label>
              <label>Until<input type="time" aria-label={`Block ${index+1} end`} aria-invalid={!!timeErrors.length} aria-describedby={timeErrors.length?`${errorId}-time`:undefined} bind:value={block.end} required/></label>
            </div>
            {#if timeErrors.length}<div class="errors" id={`${errorId}-time`} role="alert">{#each timeErrors as issue}<p>{issue.message}</p>{/each}</div>{/if}
            <fieldset class="days" aria-describedby={dayErrors.length?`${errorId}-days`:undefined}><legend>Repeat on</legend><div>{#each weekDays as value}<button class:selected={block.days.includes(value)} aria-label={`${dayNames[value]} for block ${index+1}`} aria-pressed={block.days.includes(value)} onclick={()=>block.days=block.days.includes(value)?block.days.filter(d=>d!==value):[...block.days,value]}>{dayNames[value].slice(0,3)}</button>{/each}</div><div class="presets">{#each [{label:'Every day',days:weekDays},{label:'Weekdays',days:[1,2,3,4,5]},{label:'Weekends',days:[6,0]}] as preset}<button class="quiet" onclick={()=>block.days=[...preset.days]}>{preset.label}</button>{/each}</div></fieldset>
            {#if dayErrors.length}<div class="errors" id={`${errorId}-days`} role="alert">{#each dayErrors as issue}<p>{issue.message}</p>{/each}</div>{/if}
            <ScreenPicker bind:screens={()=>block.screens,screens=>changeBlockScreens(block,screens)} label="Show these screens" {choices}
              describedby={screenErrors.length?`${errorId}-screens`:undefined}/>
            {#if screenErrors.length}<div class="errors" id={`${errorId}-screens`} role="alert">{#each screenErrors as issue}<p>{issue.message}</p>{/each}</div>{/if}
            {#if block.screens.length>1}
              <ScheduleInterval label={`Block ${index+1} loop interval (seconds)`} value={block.interval} onvalue={value=>editScheduleInterval(block,value)}/>
            {/if}
            {#if block.end<block.start}<p class="hint">The selected days are when this block starts.</p>{/if}
          </section>{:else}<p class="empty-blocks">No time blocks. The default rule runs all day.</p>{/each}
        </section>
      </div>
      <aside class="day-ahead" aria-label="Schedule preview"><h2>Draft schedule preview</h2><p class="zone"><Icon name="clock" size={15}/>{timezone}<span>{zoneHint}</span></p>
        <div class="preview-controls"><label>Day<select aria-label="Preview day" bind:value={day}>{#each weekDays as value}<option {value}>{dayNames[value]}</option>{/each}</select></label><label>Time<input type="time" aria-label="Preview time" bind:value={time}/></label></div>
        {#if issues.length}
          <p class="preview-unavailable" role="status">Fix the schedule errors to see what would play.</p>
        {:else}
          {#if preview&&ready}<div class="preview-result" aria-live="polite"><span>{dayNames[day]} at {formatMinute(minutes(time))}</span><strong>{screenNames(preview.screens, choices)}</strong><p>{preview.window?'Time block':'Default rule'}{preview.screens.length>1?` · ${preview.interval} seconds per screen`:''}</p></div>{/if}
          <ol class="timeline">{#each segments as segment}<li class:override={segment.key!=='usual'}><div class="timeline-time">{formatMinute(segment.start)} <span>– {formatMinute(segment.end)}</span></div><strong>{screenNames(segment.screens, choices)}</strong><span class="timeline-kind">{segment.key==='usual'?'Default rule':'Time block'}</span></li>{/each}</ol>
        {/if}
      </aside>
    </div>
    <p class="publish-hint"><Icon name="publish" size={16}/> Save draft to keep changes. Publish to apply them to connected displays.</p>
  {/if}
</section>
<style>
  .schedule-page { max-width:1200px;margin:0 auto;padding:36px 32px 48px; } .page-heading { display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:32px; } h1 { font-size:28px;letter-spacing:-.03em;font-weight:650;margin:0 0 8px; } h2 { font-size:18px;letter-spacing:-.02em;margin:0 0 8px;font-weight:650; } h3 { font-size:16px;margin:0;font-weight:600;font-variant-numeric:tabular-nums; } p { font-size:13px;line-height:1.7;color:var(--muted);margin:0; } .enable { display:flex;align-items:center;gap:10px;font-size:13px;white-space:nowrap;min-height:44px; }
  .schedule-grid { display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:36px;align-items:start; } .rules { min-width:0; } .usual { padding-bottom:28px;border-bottom:1px solid var(--line); } .section-heading { display:flex;align-items:start;justify-content:space-between;gap:16px;margin-bottom:20px; } .section-heading button { flex:none; } .section-heading p { max-width:53ch; } .blocks { padding-top:28px; }
  .block { padding:24px 0;border-bottom:1px solid var(--line); } .block:first-of-type { padding-top:0; } .block-heading { display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px; } .block-heading h3 span { display:block;font-size:12px;font-weight:400;color:var(--muted);margin-top:4px; } .remove { padding:8px; } .times { display:flex;gap:16px;margin-bottom:20px; } label { font-size:13px; } .times label,.preview-controls label { display:grid;gap:8px;min-width:0; } .times input { width:156px;max-width:100%;font-variant-numeric:tabular-nums; } fieldset { margin:0 0 20px;padding:0;border:0;min-width:0; } legend { font-size:13px;font-weight:600;margin-bottom:8px;padding:0; } .days>div { display:flex;gap:6px;flex-wrap:wrap; } .days button { padding:8px 10px;min-height:40px; } .days .selected { color:#066f75;background:var(--accent-soft);border-color:var(--accent); } .days .presets { gap:0;margin-top:4px; } .presets button { font-size:12px;padding:8px; } .block .hint { margin-top:12px; } .empty-blocks { padding:20px 0; }
  .day-ahead { padding:24px;background:var(--panel);border:1px solid var(--line);border-radius:8px; } .zone { display:flex;align-items:center;gap:6px;flex-wrap:wrap;overflow-wrap:anywhere;margin-bottom:24px;font-size:12px; } .zone span { flex-basis:100%;padding-left:21px; } .preview-controls { display:grid;grid-template-columns:1fr 1fr;gap:12px; } .preview-controls select,.preview-controls input { width:100%;min-width:0; } .preview-result { background:var(--accent-soft);padding:16px;margin:16px 0 24px;border-radius:7px; } .preview-result>span { font-size:12px;color:#426562;display:block; } .preview-result strong { display:block;font-size:16px;line-height:1.5;margin:6px 0; } .preview-result p { color:#426562;font-size:12px; } .timeline { list-style:none;padding:0;margin:20px 0 0; } .timeline li { position:relative;padding:0 0 24px 20px;border-left:1px solid var(--control-line);margin-left:4px; } .timeline li:last-child { padding-bottom:0; } .timeline li::before { content:'';position:absolute;left:-4px;top:6px;width:7px;height:7px;border-radius:50%;background:#91aaa7; } .timeline .override::before { background:var(--accent); } .timeline-time { font-size:12px;color:var(--ink);font-variant-numeric:tabular-nums; } .timeline-time span { color:var(--muted); } .timeline strong { display:block;font-size:13px;line-height:1.6;margin-top:4px; } .timeline-kind { font-size:12px;color:var(--muted); }
  .errors { margin:8px 0 16px; } .errors p { color:#8b2e20; } .times.invalid { margin-bottom:0; } .times [aria-invalid="true"] { border-color:#a84e3e; } .preview-unavailable { margin-top:16px; } .notice { margin-bottom:20px; } .publish-hint { display:flex;align-items:center;gap:10px;border-top:1px solid var(--line);padding-top:20px;margin-top:28px;font-size:12px; }
  @media(max-width:1000px) { .schedule-grid { grid-template-columns:minmax(0,1fr) 290px;gap:24px; } .day-ahead { padding:20px; } .section-heading { flex-wrap:wrap; } }
  @media(max-width:760px) { .schedule-page { padding:24px 20px; } .page-heading { align-items:start;flex-direction:column;gap:12px;margin-bottom:24px; } .schedule-grid { grid-template-columns:1fr; } .timeline { margin-top:24px; } .preview-result { margin-bottom:0; } h1 { font-size:25px; } .days button { padding:8px;min-width:36px; } .times { gap:12px; } .times label { flex:1; } .times input { width:100%; } .block-heading { gap:8px; } .remove { font-size:12px; } .publish-hint { align-items:start; } }
</style>
