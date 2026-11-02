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
  <fieldset><legend>Overlay layout</legend>
    <p class="hint">Drag to move. Drag a corner handle to resize the text and icons together. Arrow keys work on both controls.</p>
    {#each ['clock','weather'] as region (region)}{@const key=region as OverlayRegion}<label>{region==='clock'?'Clock alignment':'Weather alignment'}<select aria-label={region==='clock'?'Clock alignment':'Weather alignment'} value={settings.positions?.[key]?.align || (key==='weather'&&view==='everyday'?'right':'left')} onchange={event=>align(key,event.currentTarget.value as 'left'|'right')}><option value="left">Left justified</option><option value="right">Right justified</option></select></label><p class="hint">{region==='clock'?'Clock':'Weather'} size: {Math.round((settings.positions?.[key]?.scale ?? 1)*100)}%</p>{/each}
    <button type="button" onclick={()=>settings.positions={}}>Reset overlay layout</button>
  </fieldset>

</div>
<style>
  .preset-settings { min-width:0; }
  label { display:grid;gap:8px;font-size:12px;margin:16px 0; }
  select { width:100%;min-width:0; }
  fieldset { min-width:0;border:0;padding:0;margin:24px 0; }
  legend { font-size:14px;font-weight:650; }
  .hint { font-size:12px;color:var(--muted);line-height:1.6; }
</style>
