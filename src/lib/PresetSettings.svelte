<script lang="ts">
  import WeatherSettings from './WeatherSettings.svelte';
  import type { PresetSettings, PresetView, OverlayRegion } from './layout';
  let { settings=$bindable(), photos, urls, view='everyday' }: { settings:PresetSettings;view?:PresetView;photos:{id:string;caption?:string}[];urls:Record<string,string> }=$props();
  function align(region:OverlayRegion,value:'left'|'right'){
    settings.positions??={};
    settings.positions[region]={x:0,y:0,...settings.positions[region],align:value};
  }
</script>
<div class="preset-settings">
  <p class="hint">Only this view changes. Dashboard widgets and the other view stay untouched.</p>
  <fieldset><legend>Overlay layout</legend>
    <p class="hint">Drag to move. Drag a corner handle to resize the text and icons together. Arrow keys work on both controls.</p>
    {#each ['clock','weather'] as region (region)}{@const key=region as OverlayRegion}<label>{region==='clock'?'Clock alignment':'Weather alignment'}<select aria-label={region==='clock'?'Clock alignment':'Weather alignment'} value={settings.positions?.[key]?.align || (key==='weather'&&view==='everyday'?'right':'left')} onchange={event=>align(key,event.currentTarget.value as 'left'|'right')}><option value="left">Left justified</option><option value="right">Right justified</option></select></label><p class="hint">{region==='clock'?'Clock':'Weather'} size: {Math.round((settings.positions?.[key]?.scale ?? 1)*100)}%</p>{/each}
    <button type="button" onclick={()=>settings.positions={}}>Reset overlay layout</button>
  </fieldset>
  <fieldset><legend>Clock</legend>
    <label>Timezone<input aria-label="View timezone" placeholder="Frame local time" bind:value={settings.clock.timezone}/></label>
    <p class="hint">Leave blank to use the frame’s local time. Preview uses this browser’s local time. Or enter an IANA zone, such as America/New_York.</p>
    <label>Time format<select aria-label="View time format" bind:value={settings.clock.format}><option value="12">12 hour</option><option value="24">24 hour</option></select></label>
  </fieldset>
  <WeatherSettings bind:settings={settings.weather} preset/>
  <fieldset><legend>Background photos</legend>
    <label>Change photo every<select bind:value={settings.photos.interval}>{#each [15,30,60,300] as value (value)}<option {value}>{value<60?`${value} seconds`:`${value/60} minutes`}</option>{/each}</select></label>
    <label>Image fit<select bind:value={settings.photos.fit}><option value="cover">Fill & crop</option><option value="contain">Fit whole photo</option></select></label>
    <label class="checkbox"><input type="checkbox" bind:checked={settings.photos.shuffle}/> Shuffle photos</label>
    <div class="photo-selection" aria-label="View background photos">{#each photos as photo (photo.id)}<label><input type="checkbox" value={photo.id} bind:group={settings.photos.photoIds}/><img src={urls[photo.id]} alt=""/><span>{photo.caption||'Untitled photo'}</span></label>{:else}<p class="hint">Upload photos in the Photos tab, then select them here.</p>{/each}</div>
    <p class="hint">No selection shows a plain background. The library is shared; this selection is not.</p>
  </fieldset>
</div>
<style>
  .preset-settings { min-width:0; }
  label { display:grid;gap:8px;font-size:12px;margin:16px 0; }
  input:not([type=checkbox]),select { width:100%;min-width:0; }
  fieldset { min-width:0;border:0;padding:0;margin:24px 0; }
  legend { font-size:14px;font-weight:650; }
  .hint { font-size:12px;color:var(--muted);line-height:1.6; }
  .checkbox,.photo-selection label { display:flex;align-items:center;gap:8px; }
  .photo-selection { max-height:320px;overflow:auto; }
  .photo-selection img { width:42px;height:32px;object-fit:cover;border-radius:4px; }
  .photo-selection span { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
</style>
