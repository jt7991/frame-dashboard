<script lang="ts">
  import {tick} from 'svelte';
  import Horizon from './Horizon.svelte';
  import WidgetView from './Widget.svelte';
  import SeasonalEffects from './SeasonalEffects.svelte';
  import { themeStyle, type Layout } from './layout';
  import { einkFrame } from './eink';
  import './eink.css';
  let { layout, urls, label = 'Published dashboard', mode='display' }: { layout: Layout; urls: Record<string,string>; label?: string; mode?:'editor'|'display' } = $props();
  const eink = einkFrame(location.search);
  let forecastOpen=$state(false),deadline=$state(0);
  let opener:HTMLElement|null=null;
  const navigationKey=$derived(`${layout.theme.presentation || 'grid'}:${layout.theme.horizonView || 'everyday'}`);
  async function openForecast(){
    if (eink) return;
    opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    forecastOpen=true;deadline=Date.now()+5*60*1000;
    await tick();document.querySelector<HTMLButtonElement>('.forecast-overlay .back-button')?.focus({preventScroll:true});
  }
  async function back(){
    forecastOpen=false;deadline=0;
    await tick();if(opener?.isConnected)opener.focus({preventScroll:true});
  }
  function activity(){if(forecastOpen)deadline=Date.now()+5*60*1000;}
  $effect(()=>{if(navigationKey){forecastOpen=false;deadline=0;}});
  $effect(()=>{
    if(!forecastOpen||!deadline)return;
    const timer=setTimeout(()=>void back(),Math.max(0,deadline-Date.now()));
    return()=>clearTimeout(timer);
  });
</script>
<svelte:window onpointerdown={activity} onkeydown={activity}/>
{#if eink}
<main class="display eink" data-eink="true" style={`--eink-width:${eink.width}px;--eink-height:${eink.height}px`} aria-label={label}>
  {#each layout.widgets as widget (widget.id)}
    <section style:grid-column={`${widget.x+1} / span ${widget.w}`} style:grid-row={`${widget.y+1} / span ${widget.h}`} aria-label={widget.settings.title}>
      <WidgetView {widget} {urls} season={layout.theme.holiday || 'none'} weatherMode={mode} eink />
    </section>
  {/each}
</main>
{:else}
<div class="base-view" class:covered={forecastOpen} inert={forecastOpen} aria-hidden={forecastOpen}>
  {#if layout.theme.presentation === 'horizon'}
    <main class="horizon-display" aria-label={label}><Horizon {layout} {urls} {mode} paused={forecastOpen} onforecast={openForecast}/></main>
  {:else}
    <main class="display" style={themeStyle(layout)} aria-label={label}>
      {#each layout.widgets as widget (widget.id)}
        <section style:grid-column={`${widget.x+1} / span ${widget.w}`} style:grid-row={`${widget.y+1} / span ${widget.h}`} aria-label={widget.settings.title}>
          <WidgetView {widget} {urls} season={layout.theme.holiday || 'none'} weatherMode={mode} onforecast={openForecast}/>
        </section>
      {/each}
      <SeasonalEffects theme={layout.theme} motion={!forecastOpen}/>
    </main>
  {/if}
</div>
{#if forecastOpen}<main class="forecast-overlay" aria-label="Forecast"><Horizon {layout} {urls} {mode} forcedView="forecast" onback={back}/></main>{/if}
{/if}
<style>
  .base-view.covered { visibility:hidden;pointer-events:none; }
  .forecast-overlay { position:fixed;inset:0;z-index:10;width:100vw;height:100vh;overflow:hidden; }
  .horizon-display { width:100vw;height:100vh;overflow:hidden; }
  .display { position:relative; box-sizing:border-box; width:100vw; height:100vh; display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); grid-template-rows:repeat(8,minmax(0,1fr)); gap:var(--screen-gap); padding:calc(var(--screen-gap)*2.25); background:var(--screen-bg); overflow:hidden; }
  section { container-type:size; min-width:0; min-height:0; }
</style>
