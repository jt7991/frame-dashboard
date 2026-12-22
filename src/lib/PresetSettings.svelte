<script lang="ts">
  import CalendarSettings from './CalendarSettings.svelte';
  import type { CalendarAccount } from './calendar';
  import type { PresetSettings, PresetView, OverlayRegion } from './layout';
  let { settings=$bindable(), view='everyday', onconnect, saveBeforeConnect }: {
    settings:PresetSettings;
    view?:PresetView;
    onconnect:(account?:CalendarAccount)=>Promise<void>;
    saveBeforeConnect:boolean;
  }=$props();
  function align(region:OverlayRegion,value:'left'|'right'){
    settings.positions??={};
    settings.positions[region]={x:0,y:0,...settings.positions[region],align:value};
  }
  const labels={clock:'Clock',weather:'Weather',nextEvent:'Next event',driveTime:'Drive time'};
</script>
<div class="preset-settings">
  {#if view!=='calendar'}<p class="hint">Customize this screen’s overlays. Clock settings, location and the photo slideshow are shared below.</p>{/if}
  {#if view==='calendar' && settings.calendar}<CalendarSettings bind:settings={settings.calendar} {onconnect} {saveBeforeConnect}/>{/if}
  {#if view==='everyday'}
    <label class="toggle"><input type="checkbox" bind:checked={settings.showNextEvent}/>Show next event</label>
    <p class="hint">Uses the calendars, colors and timezone selected on the Calendar photo screen.</p>
  {/if}
  {#if view!=='calendar'}
    <label class="toggle"><input type="checkbox" bind:checked={settings.showDriveTime}/> Show drive time on this photo screen</label>
    {#if settings.showDriveTime}<p class="hint">Set your route in Shared preferences below. Drag the drive-time overlay to place it on the photo.</p>{/if}
  {/if}
  <fieldset><legend>Overlay layout</legend>
    <p class="hint">Drag to move. Drag a corner handle to resize the text and icons together. Arrow keys work on both controls.</p>
    {#each (view==='calendar'?['clock']:['clock','weather',...(view==='everyday'&&settings.showNextEvent?['nextEvent']:[]),...(settings.showDriveTime?['driveTime']:[])]) as region (region)}{@const key=region as OverlayRegion}<label>{labels[key]} alignment<select aria-label={`${labels[key]} alignment`} value={settings.positions?.[key]?.align || (key==='weather'&&view==='everyday'?'right':'left')} onchange={event=>align(key,event.currentTarget.value as 'left'|'right')}><option value="left">Left justified</option><option value="right">Right justified</option></select></label><p class="hint">{labels[key]} size: {Math.round((settings.positions?.[key]?.scale ?? 1)*100)}%</p>{/each}
    <button type="button" onclick={()=>settings.positions={}}>Reset overlay layout</button>
  </fieldset>
  {#if view==='calendar'}<p class="hint">Clock settings, location and the photo slideshow are shared below.</p>{/if}

</div>
<style>
  .preset-settings { min-width:0; }
  label { display:grid;gap:8px;font-size:12px;margin:16px 0; }
  .toggle { display:flex;align-items:center;gap:8px;line-height:1.6; }.toggle input{width:auto}
  select { width:100%;min-width:0; }
  fieldset { min-width:0;border:0;padding:0;margin:24px 0; }
  legend { font-size:14px;font-weight:650; }
  .hint { font-size:12px;color:var(--muted);line-height:1.6; }
</style>
