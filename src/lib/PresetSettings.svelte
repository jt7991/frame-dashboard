<script lang="ts">
  import type { PresetSettings, PresetView, OverlayRegion } from './layout';
  let { settings=$bindable(), view='everyday' }: { settings:PresetSettings;view?:PresetView }=$props();
  function align(region:OverlayRegion,value:'left'|'right'){
    settings.positions??={};
    settings.positions[region]={x:0,y:0,...settings.positions[region],align:value};
  }
</script>
<div class="preset-settings">
  <p class="hint">Customize this screen's overlays. Clock settings, location and the photo slideshow are shared below.</p>
  <label class="toggle"><input type="checkbox" bind:checked={settings.showDriveTime}/> Show drive time on this photo screen</label>
  {#if settings.showDriveTime}<p class="hint">Set your route in Shared preferences below. Drag the drive-time overlay to place it on the photo.</p>{/if}
  <fieldset><legend>Overlay layout</legend>
    <p class="hint">Drag to move. Drag a corner handle to resize the text and icons together. Arrow keys work on both controls.</p>
    {#each (settings.showDriveTime?['clock','weather','driveTime']:['clock','weather']) as region (region)}{@const key=region as OverlayRegion}{@const name=region==='clock'?'Clock':region==='weather'?'Weather':'Drive time'}<label>{name} alignment<select aria-label={`${name} alignment`} value={settings.positions?.[key]?.align || (key==='weather'&&view==='everyday'?'right':'left')} onchange={event=>align(key,event.currentTarget.value as 'left'|'right')}><option value="left">Left justified</option><option value="right">Right justified</option></select></label><p class="hint">{name} size: {Math.round((settings.positions?.[key]?.scale ?? 1)*100)}%</p>{/each}
    <button type="button" onclick={()=>settings.positions={}}>Reset overlay layout</button>
  </fieldset>

</div>
<style>
  .preset-settings { min-width:0; }
  label { display:grid;gap:8px;font-size:12px;margin:16px 0; }
  .toggle { display:flex;align-items:center;gap:8px;line-height:1.6; }
  select { width:100%;min-width:0; }
  fieldset { min-width:0;border:0;padding:0;margin:24px 0; }
  legend { font-size:14px;font-weight:650; }
  .hint { font-size:12px;color:var(--muted);line-height:1.6; }
</style>
