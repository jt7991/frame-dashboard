<script lang="ts">
  import WeatherSettings from './WeatherSettings.svelte';
  import ClockSettings from './ClockSettings.svelte';
  import CommuteSettings from './CommuteSettings.svelte';
  import type { SharedPreferences } from './layout';
  let { preferences=$bindable(), photos, urls, background=true }: { preferences:SharedPreferences;photos:{id:string;caption?:string}[];urls:Record<string,string>;background?:boolean }=$props();
</script>
<details class="shared-settings" open>
  <summary>Shared preferences · all screens</summary>
  {#if preferences.clock}<ClockSettings bind:settings={preferences.clock}/>{/if}
  <WeatherSettings bind:settings={preferences.weather}/>
  {#if preferences.commute}
    <details class="route-settings"><summary>Drive time route</summary>
      <label>Route name<input maxlength="100" bind:value={preferences.commute.title}/></label>
      <CommuteSettings bind:settings={preferences.commute} clock={preferences.clock}/>
    </details>
  {/if}
  {#if background}
    <fieldset><legend>Continuous photo slideshow</legend>
      <p class="hint">One background for Photo clock, Forecast and Calendar. Photos keep playing as the overlays change.</p>
      <label>Change photo every<select aria-label="Change background photo every" bind:value={preferences.photos.interval}>{#each [5,10,15,30,60,300] as value (value)}<option {value}>{value<60?`${value} seconds`:`${value/60} minute${value===60?'':'s'}`}</option>{/each}</select></label>
      <label>Image fit<select bind:value={preferences.photos.fit}><option value="cover">Fill &amp; crop</option><option value="contain">Fit whole photo</option></select></label>
      <label class="checkbox"><input type="checkbox" bind:checked={preferences.photos.shuffle}/> Shuffle photos</label>
      <div class="photo-selection" aria-label="Shared background photos">{#each photos as photo (photo.id)}<label><input type="checkbox" value={photo.id} bind:group={preferences.photos.photoIds}/><img src={urls[photo.id]} alt=""/><span>{photo.caption||'Untitled photo'}</span></label>{:else}<p class="hint">Upload photos in the Photos tab, then select them here.</p>{/each}</div>
      <p class="hint">No selection shows a plain background.</p>
    </fieldset>
  {/if}
</details>
<style>
  .shared-settings { min-width:0;border-top:1px solid var(--line);margin-top:28px;padding-top:20px; }
  summary { font-size:14px;font-weight:650;cursor:pointer;line-height:1.6; }
  label { display:grid;gap:8px;font-size:12px;margin:16px 0; }
  select { width:100%;min-width:0; }
  input:not([type=checkbox]) { width:100%;min-width:0; }
  .route-settings { margin-top:28px; }
  fieldset { min-width:0;border:0;padding:0;margin:28px 0 0; }
  legend { font-size:14px;font-weight:650; }
  .hint { font-size:12px;color:var(--muted);line-height:1.6; }
  .checkbox,.photo-selection label { display:flex;align-items:center;gap:8px; }
  .photo-selection { max-height:320px;overflow:auto; }
  .photo-selection img { width:42px;height:32px;object-fit:cover;border-radius:4px; }
  .photo-selection span { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
</style>
