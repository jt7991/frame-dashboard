<script lang="ts">
  import {editorPB as pb,errorMessage} from './pb';
  import type {Widget} from './layout';
  type Place={label:string;latitude:number;longitude:number};
  let {settings=$bindable(),preset=false}:{settings:Widget['settings'];preset?:boolean}=$props();
  let query=$state(''),results=$state<Place[]>([]),busy=$state(false),notice=$state('');
  async function search(event:SubmitEvent){
    event.preventDefault();if(query.trim().length<2)return;
    busy=true;notice='';results=[];
    try {const data=await pb.send<{results:Place[]}>('/api/frame/locations',{query:{q:query.trim()},requestKey:'weather-location-search'});results=data.results;if(!results.length)notice='No places found. Try a city name. US ZIP codes are also supported.';}
    catch(error){notice=errorMessage(error);}finally{busy=false;}
  }
  function choose(place:Place){settings.latitude=place.latitude;settings.longitude=place.longitude;settings.location=place.label;results=[];query='';notice='Location selected. Save and publish when ready.';}
</script>
<section class="weather-settings" aria-label="Weather settings">
  <h3>Location</h3>
  {#if settings.location}<p class="selected-location">{settings.location}</p>{:else}<p class="hint">Choose a place. There is no default location.</p>{/if}
  <form onsubmit={search}><label for="weather-place-query">Search for a place</label><div class="search-row"><input id="weather-place-query" bind:value={query} placeholder="City name or US ZIP code" minlength="2" maxlength="100" required autocomplete="off"/><button disabled={busy||query.trim().length<2}>{busy?'Searching…':'Search'}</button></div></form>
  {#if notice}<p class="hint" role="status">{notice}</p>{/if}
  {#if results.length}<ul aria-label="Matching locations">{#each results as place,i (i)}<li><button type="button" onclick={()=>choose(place)}>{place.label}</button></li>{/each}</ul>{/if}
  <label>Temperature unit<select aria-label="Temperature unit" bind:value={settings.unit}><option value="celsius">Celsius · °C</option><option value="fahrenheit">Fahrenheit · °F</option></select></label>
  <p class="hint">{preset ? 'Location and units belong only to this view. Save and publish to update the frame.' : 'Location and units belong to this widget. Changes reach the frame only after publishing. Make it at least four rows tall to show the three-day outlook.'}</p>
  <p class="attribution">Weather: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · Places: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> · ZIPs: <a href="https://www.zippopotam.us/" target="_blank" rel="noreferrer">Zippopotam.us</a></p>
</section>
<style>
  .weather-settings { margin-top:26px; }
  h3 { font-size:12px;font-weight:600;margin:0 0 10px; }
  label { display:grid;gap:8px;font-size:12px;margin:18px 0; }
  .selected-location { font-size:13px;font-weight:600;line-height:1.6;padding:12px;border-radius:8px;background:var(--accent-soft);margin:0; }
  .search-row { display:flex;gap:6px; }
  input { width:100%;min-width:0; } .search-row button { font-size:11px;padding:8px; }
  select { width:100%; }
  ul { padding:0;margin:12px 0;list-style:none;display:grid;gap:6px; }
  li button { width:100%;justify-content:start;text-align:left;font-size:12px;line-height:1.5; }
  .attribution { font-size:10px;color:var(--muted);line-height:1.6;margin-top:20px; }
</style>
