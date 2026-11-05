<script lang="ts">
  import {onMount} from 'svelte';
  import {editorPB,errorMessage} from './pb';
  import type {Widget} from './layout';
  let {settings=$bindable()}:{settings:Widget['settings']}=$props();
  let calendars=$state<{id:string;label:string;color:string}[]>([]),error=$state(''),loading=$state(true);
  async function load(){loading=true;error='';try{calendars=(await editorPB.send<{calendars:typeof calendars}>('/api/frame/calendar/calendars',{})).calendars;}catch(e){error=errorMessage(e);}finally{loading=false;}}
  onMount(()=>{void load();});
  function toggle(c:typeof calendars[number],checked:boolean){settings.calendars=checked?[...(settings.calendars||[]),{id:c.id,color:c.color}]:(settings.calendars||[]).filter(x=>x.id!==c.id);}
</script>
<label>Calendar view<select aria-label="Calendar view" bind:value={settings.calendarView}><option value="agenda">Agenda · next 7 days</option><option value="day">Day · today</option><option value="week">Week · Monday–Sunday</option></select></label>
<label>Calendar timezone<input aria-label="Calendar timezone" value={settings.timezone} placeholder="America/New_York" onchange={e=>{try{new Intl.DateTimeFormat('en',{timeZone:e.currentTarget.value});settings.timezone=e.currentTarget.value;error='';}catch{error='Enter a valid IANA timezone, such as America/New_York.';}}}/></label>
<p class="hint">All-day dates stay on their calendar date. Timed events use this timezone. Week views work best in wide widgets.</p>
<fieldset><legend>Calendars · {settings.calendars?.length||0} of 8</legend>
  {#if loading}<p role="status">Loading calendars…</p>{:else if !calendars.length}<p>Connect Google Calendar in Integrations to choose calendars.</p>{/if}
  {#each calendars as c}
    {@const selected=settings.calendars?.find(x=>x.id===c.id)}
    <label class="checkbox"><input type="checkbox" checked={Boolean(selected)} disabled={!selected&&(settings.calendars?.length||0)>=8} onchange={e=>toggle(c,e.currentTarget.checked)}/>{c.label}</label>
    {#if selected}<label>Color · {c.label}<input type="color" bind:value={selected.color}/></label>{/if}
  {/each}
  {#each (settings.calendars||[]).filter(c=>!calendars.some(x=>x.id===c.id)) as c}<p>Calendar unavailable <button onclick={()=>settings.calendars=settings.calendars?.filter(x=>x.id!==c.id)}>Remove selection</button></p>{/each}
  <button onclick={load} disabled={loading}>Refresh calendars</button>
</fieldset>
{#if error}<p role="alert">{error}</p>{/if}
<style>
  label{display:grid;gap:8px;font-size:12px;margin:18px 0}input,select{width:100%;min-width:0}.checkbox{display:flex;align-items:center;gap:10px;line-height:1.5;overflow-wrap:anywhere}.checkbox input{width:auto;flex:none}input[type=color]{height:38px}fieldset{border:0;border-top:1px solid var(--line);padding:18px 0 0;margin:24px 0 0;min-width:0}legend{font-size:12px;padding:0 8px 0 0}p{font-size:12px;line-height:1.7}button{font-size:12px}
</style>
