<script lang="ts">
  import { onMount } from 'svelte';
  import { holidays, holidayTheme } from './holidays';
  import { resolveHoliday } from './holiday-calendar';
  import type { Layout } from './layout';
  let {theme=$bindable()}:{theme:Layout['theme']}=$props();
  let now = $state(new Date());
  const activeHoliday = $derived(resolveHoliday(theme.holiday, now));
  const selection = $derived(theme.holiday === 'auto' || holidayTheme(theme.holiday) ? theme.holiday : 'none');
  onMount(() => { const timer=setInterval(()=>now=new Date(),30000);return()=>clearInterval(timer); });
</script>
<details class="seasonal-settings">
  <summary>Seasonal theme · all views</summary>
  <p>Shared by Dashboard, Photo clock and Forecast on displays using this surface. Save and publish to apply.</p>
  <label>Seasonal theme<select aria-label="Seasonal theme" value={selection} onchange={e=>theme.holiday=e.currentTarget.value as Layout['theme']['holiday']}><option value="none">None</option><option value="auto">Automatic · next holiday within 30 days</option>{#each holidays as holiday (holiday.id)}<option value={holiday.id}>{holiday.name}</option>{/each}</select></label>
  <p>Available themes: Halloween, Thanksgiving and Christmas. Automatic follows the frame’s local date. Photos and weather settings stay independent.</p>
  {#if theme.holiday === 'auto'}<p>Active now: <strong>{activeHoliday?.name || 'None · no holiday within 30 days'}</strong>. The frame uses its own local date.</p>{/if}
  <fieldset><legend>Screen effects</legend>
    <label>Intensity<select aria-label="Effects intensity" value={theme.effects?.level || 'off'} onchange={e=>theme.effects={...theme.effects,level:e.currentTarget.value as 'off'|'subtle'|'standard'}}><option value="off">Off</option><option value="subtle">Subtle</option><option value="standard">Standard</option></select></label>
    {#each [{key:'bats',label:'Bats'},{key:'spider',label:'Spider'},{key:'webs',label:'Corner webs'},{key:'snow',label:'Snow'},{key:'leaves',label:'Falling leaves'},{key:'turkey',label:'Running turkey'}] as effect (effect.key)}<label class="checkbox"><input type="checkbox" checked={theme.effects?.[effect.key as 'bats'|'spider'|'webs'|'snow'|'leaves'|'turkey'] !== false} onchange={e=>theme.effects={...theme.effects,level:theme.effects?.level || 'off',[effect.key]:e.currentTarget.checked}}/>{effect.label}</label>{/each}
    <p>Halloween: bats, spider and webs. Christmas: snow. Thanksgiving: falling leaves and a turkey running along the bottom. Motion respects reduced-motion settings; the editor shows static decorations only.</p>
    {#if activeHoliday?.id === 'thanksgiving' && (!theme.effects || theme.effects.level === 'off')}<p>Choose Subtle or Standard intensity to show the Thanksgiving leaves and turkey, then save and publish.</p>{/if}
  </fieldset>
</details>
<style>
  .seasonal-settings { border-bottom:1px solid var(--line);padding-bottom:20px;margin-bottom:24px; }
  summary { cursor:pointer;font-size:13px;font-weight:650;line-height:1.5; }
  summary:focus-visible { outline:2px solid var(--accent);outline-offset:4px; }
  p { color:var(--muted);font-size:12px;line-height:1.6;margin:14px 0; }
  label { display:grid;gap:8px;font-size:12px;margin:16px 0; }
  select { width:100%;min-width:0; }
  .checkbox { display:flex;align-items:center;gap:8px; }
  fieldset { border:0;padding:0;min-width:0;margin:24px 0 0; }
  legend { font-size:13px;font-weight:650; }
</style>
