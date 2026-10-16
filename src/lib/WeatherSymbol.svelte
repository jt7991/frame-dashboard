<script lang="ts">
  import {conditions} from './weather';
  let {code,isDay=true}:{code:number|null;isDay?:boolean}=$props();
  const icon=$derived(conditions(code).icon);
</script>
<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if icon==='clear'}
    {#if isDay}<circle class="sun-glow" cx="32" cy="32" r="21" stroke="none"/><circle class="sun" cx="32" cy="32" r="12"/><path class="sun" d="M32 8v6M32 50v6M8 32h6M50 32h6M15 15l4 4M45 45l4 4M15 49l4-4M45 19l4-4"/>{:else}<path class="moon" d="M44 43A21 21 0 0 1 22 12a21 21 0 1 0 22 31Z"/>{/if}
  {:else}
    {#if icon==='partly'}{#if isDay}<circle class="sun" cx="23" cy="23" r="10"/><path class="sun" d="M23 5v4M5 23h4M10 10l3 3M36 10l-3 3"/>{:else}<path class="moon" d="M32 27A14 14 0 0 1 19 8a14 14 0 1 0 13 19Z"/>{/if}{/if}
    <path class="cloud-back" transform="translate(8 -6) scale(.8)" d="M18 43a10 10 0 0 1-1-20 15 15 0 0 1 29 3 9 9 0 0 1 0 18H18Z"/>
    <path class="cloud" d="M18 43a10 10 0 0 1-1-20 15 15 0 0 1 29 3 9 9 0 0 1 0 18H18Z"/>
    {#if icon==='rain'}<path class="rain" d="m23 49-3 6m14-6-3 6m14-6-3 6"/>
    {:else if icon==='snow'}<path class="rain" d="M21 50v7m-3-5 6 3m0-3-6 3M42 50v7m-3-5 6 3m0-3-6 3"/>
    {:else if icon==='storm'}<path class="bolt" d="m34 44-9 11h8l-3 8 13-14h-9l4-5Z"/>
    {:else if icon==='fog'}<path class="fog" d="M14 51h36M20 57h24"/>{/if}
  {/if}
</svg>
<style>
  svg { display:block;width:100%;height:100%;overflow:visible; }
  .sun-glow { fill:#f4c95d;opacity:.18; }
  .sun { color:#d4a144;fill:#f4cd6d;stroke-width:2; } path.sun { fill:none;stroke-width:3; }
  .moon { color:#879dbd;fill:#d5e0f0;stroke-width:1.5; }
  .cloud-back { fill:#b6ccdc;stroke:none; }
  .cloud { color:#89a8c0;fill:#fff;stroke-width:1.6; }
  .fog { color:#89a8c0; }
  .rain { color:#6399c1;stroke-width:2.5; }
  .bolt { fill:#edc062;stroke:#d4a144;stroke-width:1; }
  /* Black shapes on white. The cloud stays filled so the sun or moon behind it remains readable. */
  :global(main.display.eink) svg { color:#000; overflow:hidden; }
  :global(main.display.eink) .sun-glow,:global(main.display.eink) .cloud-back { display:none; }
  :global(main.display.eink) .sun { color:#000; fill:#000; stroke:none; }
  :global(main.display.eink) path.sun { fill:none; stroke:#000; stroke-width:2px; vector-effect:non-scaling-stroke; }
  :global(main.display.eink) .moon,:global(main.display.eink) .bolt { color:#000; fill:#000; stroke:none; }
  :global(main.display.eink) .cloud { color:#000; fill:#fff; stroke:#000; stroke-width:2px; vector-effect:non-scaling-stroke; }
  :global(main.display.eink) .rain,:global(main.display.eink) .fog { color:#000; stroke:#000; stroke-width:2px; vector-effect:non-scaling-stroke; }
</style>
