<script lang="ts">
  import { onMount } from 'svelte';
  import { editorPB, errorMessage } from './pb';
  import type { Widget } from './layout';
  import { driveArrival, driveCheckedTime, driveDuration, estimateRequest, mapsRoute, routeConfigured, TRAFFIC_REFRESH_MS, type DriveEstimate, type DriveClock } from './commute';
  let { settings=$bindable(), clock={} }: { settings:Widget['settings']; clock?:DriveClock } = $props();
  let ready=$state<boolean | null>(null), statusError=$state(''), busy=$state(false), error=$state(''), data=$state<DriveEstimate | null>(null);
  const route=$derived(JSON.stringify({origin:settings.origin, destination:settings.destination, avoidTolls:settings.avoidTolls}));
  let controller:AbortController | undefined;
  onMount(() => {
    const statusController=new AbortController(), deadline=setTimeout(() => statusController.abort(), 15000);
    editorPB.send<{configured:boolean}>('/api/frame/commute-status', {signal:statusController.signal, requestKey:null})
      .then(result => { ready=result.configured; }).catch(() => { if (!statusController.signal.aborted) statusError='Could not check Google Routes setup. Try checking the route.'; }).finally(() => clearTimeout(deadline));
    return () => { clearTimeout(deadline); statusController.abort(); controller?.abort(); };
  });
  $effect(() => { route; controller?.abort(); data=null; error=''; busy=false; });
  async function check() {
    const selectedRoute=route, currentController=new AbortController(); controller=currentController;
    busy=true; error=''; data=null;
    const deadline=setTimeout(() => currentController.abort(), 15000);
    try {
      const result=await estimateRequest(editorPB, '/api/frame/commute-preview', currentController.signal, JSON.parse(selectedRoute));
      if (!currentController.signal.aborted && selectedRoute===route) data=result;
    } catch (reason) { if (selectedRoute===route && controller===currentController) error=currentController.signal.aborted ? 'The traffic check timed out. Try again.' : errorMessage(reason); }
    finally { clearTimeout(deadline); if (controller===currentController) busy=false; }
  }
  $effect(() => {
    if (!data) return;
    const timer=setTimeout(() => { data=null; }, TRAFFIC_REFRESH_MS);
    return () => clearTimeout(timer);
  });
</script>
<section aria-label="Drive time settings">
  <label>Starting address<input maxlength="300" autocomplete="off" placeholder="Street, city, state or postal code" bind:value={settings.origin}/></label>
  <label>Destination address<input maxlength="300" autocomplete="off" placeholder="Street, city, state or postal code" bind:value={settings.destination}/></label>
  <label class="toggle"><input type="checkbox" checked={Boolean(settings.avoidTolls)} onchange={event=>settings.avoidTolls=event.currentTarget.checked}/> Avoid toll roads</label>
  <p class="hint">Google prefers routes without tolls where reasonable. The Google Maps link uses Maps' own route preferences.</p>
  <p class="hint">Include the city and state or postal code. Addresses are sent to Google when checking traffic. Use a short route name, such as Home to work.</p>
  {#if ready===false}<p class="setup" role="status">Google Routes needs server setup. Enable the Routes API and billing in your Google Cloud project, then set <code>GOOGLE_MAPS_ROUTES_API_KEY</code> on the server and restart it. Your Google sign-in alone does not enable traffic estimates. <a href="https://developers.google.com/maps/documentation/routes/get-api-key" target="_blank" rel="noreferrer">Google setup instructions</a></p>{/if}
  {#if statusError}<p class="hint" role="status">{statusError}</p>{/if}
  <button type="button" onclick={check} disabled={busy || ready===false || !routeConfigured(settings.origin,settings.destination)}>{busy?'Checking traffic…':'Check drive time'}</button>
  <div role="status">
    {#if error}<p class="feedback">{error}</p>{/if}
    {#if data}<p class="result">{driveDuration(data.seconds)} with current traffic</p><p class="hint">ETA {driveArrival(data.seconds,data.fetchedAt,clock)} · leaving at the checked time</p><p class="hint">Checked {driveCheckedTime(data.fetchedAt,clock)}</p><p class="source" translate="no">Google Maps</p>{/if}
  </div>
  {#if routeConfigured(settings.origin,settings.destination)}<a class="map-link" href={mapsRoute(settings.origin!,settings.destination!)} target="_blank" rel="noreferrer">Open route in Google Maps</a>{/if}
  <p class="hint">This route is shared by photo-screen overlays and Drive time widgets. Save and publish to update the frame. Checks run every 10 minutes while the overlay is visible. Automatic and manual checks share a hard limit of 150/day and 4,500/month for this app.</p>
</section>
<style>
  section { margin-top:26px; }
  label { display:grid;gap:8px;font-size:12px;margin:18px 0; }
  input:not([type=checkbox]) { width:100%;min-width:0; }
  .toggle { display:flex;align-items:center;gap:8px;line-height:1.6; }
  .hint,.setup,.feedback { font-size:12px;line-height:1.7;overflow-wrap:anywhere; }
  .hint { color:var(--muted); }
  .setup { padding:12px;background:var(--accent-soft);border-radius:8px; }
  code { font-size:11px; }
  button { min-height:44px;font-size:12px; }
  .result { font-size:17px;font-weight:600;margin:18px 0 0; }
  .source { font:400 12px/1.5 sans-serif;color:var(--text);letter-spacing:normal;white-space:nowrap; }
  .map-link { display:block;margin:18px 0;font-size:12px;line-height:1.6; }
</style>
