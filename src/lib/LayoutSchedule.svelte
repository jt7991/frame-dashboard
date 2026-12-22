<script lang="ts">
  import {onMount} from 'svelte';
  import {surfaceClock, type Board, type Layout} from './layout';
  import {formatMinute, lastValidScheduleInterval, scheduleAt, scheduleFor, scheduleTime, screenChoices, screenChoicesFor, screenNames, type ScreenSchedule} from './schedule';
  import Icon from './Icon.svelte';

  let {board, schedule=$bindable(), published, onedit}:{
    board:Board;
    schedule:ScreenSchedule;
    published:string;
    onedit:()=>void;
  }=$props();

  let now=$state(new Date());
  let target=$state('');
  const position=$derived(schedule.rotation.indexOf(board.id));
  const included=$derived(schedule.windows.flatMap((block,index)=>block.screens.includes(board.id)?[index+1]:[]));
  const offSchedule=$derived(position<0&&(!schedule.enabled||!included.length));
  const publishedLayout:Layout|null=$derived(published ? JSON.parse(published) : null);
  const playback=$derived.by(()=>{
    if(!publishedLayout||publishedLayout.theme.kind==='eink')return null;
    const zone=surfaceClock(publishedLayout).timezone||'';
    const {day,minute}=scheduleTime(now,zone);
    const rule=scheduleAt(scheduleFor(publishedLayout),day,minute);
    const choices=[...screenChoicesFor(publishedLayout),...screenChoices];
    return {time:formatMinute(minute),zone:zone||'browser time',screens:screenNames(rule.screens,choices),interval:rule.interval,count:rule.screens.length};
  });

  onMount(()=>{
    const timer=setInterval(()=>now=new Date(),15000);
    return ()=>clearInterval(timer);
  });

  function addToSchedule(){
    if(!offSchedule)return;
    const block=schedule.enabled&&schedule.windows.find(item=>item.id===target);
    if(block){
      block.screens.push(board.id);
      if(block.screens.length>1)block.interval??=lastValidScheduleInterval(schedule);
    }else schedule.rotation.push(board.id);
    target='';
  }
</script>

<section aria-label="Screen playback">
  <div class="schedule-line">
    <div class="info" aria-live="polite">
      <strong><Icon name="schedule" size={16}/>{offSchedule?'Off schedule':position>=0?'Default rule':'Time blocks only'}</strong>
      {#if offSchedule}
        <span>{board.name} is outside the schedule.</span>
        {#if included.length&&!schedule.enabled}<span>Its time blocks are paused.</span>{/if}
      {:else}
        <span>{#if position>=0}{schedule.rotation.length>1?`Screen ${position+1} of ${schedule.rotation.length}`:'Only screen'}{/if}{#if schedule.enabled&&included.length}{position>=0?' · ':''}Block{included.length>1?'s':''} {included.join(', ')}{/if}</span>
      {/if}
    </div>
    <div class="actions" class:joining={offSchedule}>
      {#if offSchedule}
        {#if schedule.enabled && schedule.windows.length}
          <select aria-label="Schedule rule" bind:value={target}>
            <option value="">Default rule</option>
            {#each schedule.windows as block,index (block.id)}
              <option value={block.id}>Block {index+1} · {block.start} – {block.end}</option>
            {/each}
          </select>
        {/if}
        <button type="button" onclick={addToSchedule}>Add to schedule</button>
      {/if}
      <button type="button" class="quiet" aria-label="Edit screen schedule" onclick={onedit}>Edit schedule</button>
    </div>
  </div>
  <div class="published">
    {#if playback}
      <span>Published schedule at {playback.time} ({playback.zone})</span>
      <strong>{playback.screens}{playback.count>1?` · ${playback.interval}s each`:''}</strong>
    {:else if publishedLayout}
      <span>Published as an e-ink panel.</span>
    {:else}
      <span>This surface hasn’t been published yet.</span>
    {/if}
  </div>
</section>

<style>
  section { margin-top:16px; padding:14px 0; border-block:1px solid var(--control-line); }
  .schedule-line,.actions { display:flex;flex-wrap:wrap;align-items:center;gap:8px; }
  .schedule-line { justify-content:space-between; }
  .info { display:grid;gap:4px;min-width:0; }
  .info strong { display:flex;align-items:center;gap:7px;font-size:14px;font-weight:650; }
  span { color:var(--muted);font-size:13px;line-height:1.5;overflow-wrap:anywhere; }
  .actions { min-width:0; }
  .actions button,.actions select { font-size:13px; min-height:42px; }
  .actions select { max-width:100%; }
  .actions button:not(.quiet) { color:#066f75;border-color:var(--accent);font-weight:600; }
  .quiet { padding-inline:8px; text-decoration:underline; text-underline-offset:3px; }
  .published { display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 8px;margin-top:12px; }
  .published strong { font-size:13px;line-height:1.55;overflow-wrap:anywhere; }
  @media(max-width:480px) {
    .actions.joining { width:100%; }
    .actions select { flex-basis:100%; }
    .actions button,.actions select { min-height:44px; }
  }
</style>
