<script lang="ts">
  import {minScheduleInterval,maxScheduleInterval,scheduleIntervalError,validScheduleInterval} from './schedule';

  let {label,value,onvalue}:{label:string;value:number|undefined;onvalue:(value:number|undefined)=>void}=$props();
  const id=$props.id();
  const invalid=$derived(!validScheduleInterval(value));
</script>

<div class="pace">
  <label for={id}>Loop interval (seconds)</label>
  <input {id} type="number" aria-label={label} min={minScheduleInterval} max={maxScheduleInterval} step="1" required
    aria-invalid={invalid} aria-describedby={invalid?`${id}-help ${id}-error`:`${id}-help`}
    bind:value={()=>Number.isFinite(value)?value:null,value=>onvalue(value??undefined)}/>
  <p id={`${id}-help`}>Time per screen, from 15 to 3600 seconds.</p>
  {#if invalid}<p id={`${id}-error`} role="alert">{scheduleIntervalError}</p>{/if}
</div>

<style>
  .pace { display:grid;grid-template-columns:auto minmax(0,140px);justify-content:start;align-items:center;gap:6px 12px;margin-top:20px;font-size:13px; }
  input { width:100%;min-width:0;font-variant-numeric:tabular-nums; }
  p { grid-column:1/-1;margin:0;color:var(--muted);line-height:1.6; }
  input[aria-invalid="true"] { border-color:#a84e3e; }
  p[role="alert"] { color:#8b2e20; }
  @media(max-width:380px) { .pace { grid-template-columns: minmax(0,140px); } }
</style>
