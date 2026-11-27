<script lang="ts">
  import { onMount } from 'svelte';
  import { resolveHoliday } from './holiday-calendar';
  import type { Layout } from './layout';
  import type { EffectOptions } from './seasonal-effects';
  import './seasonal-effects.css';
  let { theme, motion = true }: { theme: Layout['theme']; motion?: boolean } = $props();
  let root = $state<HTMLDivElement>();
  let width = $state(1920), height = $state(1080), now = $state(new Date());
  const holiday = $derived(resolveHoliday(theme.holiday, now)?.id);
  // Publication polling must not restart a burst or reset its quiet interval.
  const options = $derived(JSON.stringify({ holiday, level: theme.effects?.level || 'off', motion, bats: theme.effects?.bats, spider: theme.effects?.spider, snow: theme.effects?.snow, santa: theme.effects?.santa, webs: theme.effects?.webs, leaves: theme.effects?.leaves, turkey: theme.effects?.turkey }));
  onMount(() => { const timer = setInterval(() => now = new Date(), 30000); return () => clearInterval(timer); });
  $effect(() => {
    const element = root, settings: EffectOptions = JSON.parse(options);
    if (!element || !settings.holiday || settings.level === 'off') return;
    let cancelled = false, dispose: (() => void) | undefined;
    void import('./seasonal-effects').then(({ mountEffects }) => { if (!cancelled) dispose = mountEffects(element, settings); }).catch(() => { /* Keep the useful dashboard visible if effects cannot load. */ });
    return () => { cancelled = true; dispose?.(); };
  });
</script>
<div class="effects-viewport" bind:clientWidth={width} bind:clientHeight={height} aria-hidden="true">
  <div class="effects-stage" bind:this={root} style:transform={`scale(${width / 1920},${height / 1080})`}>
    <div class="seasonal-webs"></div><div class="seasonal-actors"></div><canvas class="seasonal-snow" width="1920" height="1080"></canvas>
  </div>
</div>
<style>.effects-viewport{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5}.effects-stage{position:absolute;inset:0;width:1920px;height:1080px;transform-origin:0 0;pointer-events:none}</style>
