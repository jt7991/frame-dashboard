<script lang="ts">
  import { displayPB } from './pb';
  import { onMount } from 'svelte';
  import { trafficPoller } from './traffic-poller';
  import type { Widget } from './layout';
  import { driveArrival, driveDuration, estimateRequest, routeConfigured, type DriveEstimate } from './commute';
  let { widget, mode='display', photo=false, active=true, now=new Date(), clock={} }: { widget:Widget; mode?:'editor'|'display'; photo?:boolean; active?:boolean; now?:Date; clock?:{timezone?:string;format?:'12'|'24'} } = $props();
  let pageVisible=$state(!document.hidden);
  let poller=$state<ReturnType<typeof trafficPoller<DriveEstimate>> | null>(null);
  let data = $state<DriveEstimate | null>(null), error = $state(''), loading = $state(false);
  const request = $derived(JSON.stringify({ id:widget.id, origin:widget.settings.origin, destination:widget.settings.destination, avoidTolls:widget.settings.avoidTolls, mode, photo }));
  const configured = $derived(routeConfigured(widget.settings.origin, widget.settings.destination));
  $effect(() => {
    const config = JSON.parse(request) as { id:string; origin?:string; destination?:string; mode:string; photo:boolean };
    data=null; error=''; loading=false;
    if (config.mode !== 'display' || !routeConfigured(config.origin, config.destination)) return;
    const current=trafficPoller<DriveEstimate>({
      load:signal=>estimateRequest(displayPB,config.photo?'/api/frame/photo-commute':`/api/frame/commute/${encodeURIComponent(config.id)}`,signal),
      onStart:()=>{loading=true;error='';},onData:next=>{data=next;loading=false;},
      onError:reason=>{loading=false;error=(reason as {status?:number}).status===429?'Traffic checks paused by the request limit. Retrying in 10 minutes.':'Traffic unavailable. Checking again in 10 minutes.';},
      onPause:()=>{loading=false;},onExpire:()=>{data=null;},
    });
    poller=current;
    return () => { current.dispose(); };
  });
  $effect(()=>{poller?.setActive(active&&pageVisible);});
  onMount(()=>{
    const changed=()=>pageVisible=!document.hidden;
    document.addEventListener('visibilitychange',changed);
    return()=>document.removeEventListener('visibilitychange',changed);
  });
</script>
<section class="drive-time" class:photo aria-label={widget.settings.title || 'Drive time'}>
  <h2>{widget.settings.title || 'Drive time'}</h2>
  {#if data}
    <p class="duration">{driveDuration(data.seconds)}</p>
    <p class="detail">ETA {driveArrival(data.seconds,now.getTime(),clock)}</p>
    <p class="checked">Leaving now · with traffic · Checked {new Date(data.fetchedAt).toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit'})}</p>
    <span class="source" translate="no">Google Maps</span>
  {:else if photo && mode==='editor'}
    <p class="duration">— min</p>
    <p class="detail">ETA —</p>
    <p class="detail">{configured?'Traffic estimate appears on the frame':'Set a route in Shared preferences'}</p>
    <p class="checked">Every 10 minutes while visible</p>
    <span class="source">Preview · no live traffic</span>
  {:else}
    <p class="empty">{!configured ? 'Set a route in Shared preferences.' : mode==='editor' ? 'Route set · check in Shared preferences' : loading ? 'Checking traffic…' : error || 'Waiting for the next traffic check.'}</p>
  {/if}
</section>
<style>
  .drive-time { height:100%;padding:5cqh 5cqw;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:2cqh;background:var(--card);color:var(--text);border-radius:var(--widget-radius-override,min(7cqw,12cqh));overflow:auto; }
  .drive-time h2 { flex-shrink:0;font-size:min(5cqw,11cqh); }
  .duration { font-size:min(14cqw,28cqh);font-weight:800;line-height:1.15;font-variant-numeric:tabular-nums; }
  .detail,.checked,.empty { font-size:min(4cqw,9cqh);line-height:1.4;overflow-wrap:anywhere; }
  .source { align-self:flex-start;flex-shrink:0;font:400 12px/1.3 sans-serif;letter-spacing:normal;white-space:nowrap;margin-top:1cqh; }
  .photo { height:auto;padding:0;gap:calc(var(--hu)*.35);background:transparent;color:white;border-radius:0;overflow:visible;text-align:var(--overlay-align,left);max-width:calc(var(--hu)*38); }
  .photo h2 { margin:0;font-size:calc(var(--hu)*2);line-height:1.3;font-weight:650; }
  .photo p { margin:0; }
  .photo .duration { font-size:calc(var(--hu)*6);font-weight:700;letter-spacing:-.025em; }
  .photo .detail,.photo .checked,.photo .empty { font-size:calc(var(--hu)*1.25);line-height:1.4; }
  .photo .source { align-self:var(--overlay-justify,flex-start);color:white;margin-top:0; }
</style>
