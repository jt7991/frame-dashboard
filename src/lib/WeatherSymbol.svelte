<script lang="ts">
  import { weatherIcon } from './weather';
  let {code,isDay=true}:{code:number|null;isDay?:boolean}=$props();
  const icon=$derived(weatherIcon(code,isDay));
</script>
<img class="weather-symbol" src={`/weather-icons/${icon}.svg`} alt="" aria-hidden="true" draggable="false" width="128" height="128"/>
<style>
  .weather-symbol { display:block;width:100%;height:100%;object-fit:contain; }
</style>
