<script lang="ts">
  import {screenChoices,type ScreenId} from './schedule';
  let {screens=$bindable(),label,choices=screenChoices}:{screens:ScreenId[];label:string;choices?:{id:string;label:string}[]}=$props();
  function toggle(id:ScreenId){screens=screens.includes(id)?screens.filter(s=>s!==id):[...screens,id];}
  function move(index:number,direction:number){const next=[...screens];[next[index],next[index+direction]]=[next[index+direction],next[index]];screens=next;}
  const labelFor=(id:string)=>choices.find(screen=>screen.id===id)?.label||'Layout';
</script>
<fieldset>
  <legend>{label}</legend>
  <div class="choices">{#each choices as screen}<button type="button" class:chosen={screens.includes(screen.id)} aria-pressed={screens.includes(screen.id)} onclick={()=>toggle(screen.id)}>{screen.label}</button>{/each}</div>
  {#if screens.length>1}<ol aria-label="Rotation order">{#each screens as id,index}<li><span>{index+1}. {labelFor(id)}</span><button class="quiet" type="button" aria-label={`Move ${labelFor(id)} earlier`} disabled={index===0} onclick={()=>move(index,-1)}>Earlier</button><button class="quiet" type="button" aria-label={`Move ${labelFor(id)} later`} disabled={index===screens.length-1} onclick={()=>move(index,1)}>Later</button></li>{/each}</ol>{/if}
</fieldset>
<style>
  fieldset { border:0;padding:0;margin:0;min-width:0; } legend { padding:0;margin-bottom:8px;font-size:13px;font-weight:600; }
  .choices { display:flex;flex-wrap:wrap;gap:8px; } .chosen { background:var(--accent-soft);border-color:var(--accent);color:#066f75; }
  ol { list-style:none;padding:0;margin:12px 0 0;max-width:440px; } li { display:flex;align-items:center;border-bottom:1px solid var(--line);font-size:13px;gap:4px; } li span { flex:1; } li button { font-size:12px;min-height:40px;padding:8px; }
</style>
