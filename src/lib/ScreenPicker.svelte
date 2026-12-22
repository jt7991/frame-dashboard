<script lang="ts">
  import {tick} from 'svelte';
  import {screenChoices,type ScreenId} from './schedule';

  let {screens=$bindable(),label,choices=screenChoices,describedby}:{
    screens:ScreenId[];
    label:string;
    choices?:{id:ScreenId;label:string}[];
    describedby?:string;
  }=$props();
  const id=$props.id();
  const rows=$derived([
    ...[...new Set(screens)].map(id=>choices.find(choice=>choice.id===id)??{id,label:'Unavailable screen'}),
    ...choices.filter(choice=>!screens.includes(choice.id)),
  ]);
  let announcement=$state('');

  function toggle(id:ScreenId){
    screens=screens.includes(id)?screens.filter(screen=>screen!==id):[...screens,id];
    announcement='';
  }

  async function move(index:number,direction:number,label:string,button:HTMLButtonElement){
    const target=index+direction;
    if(target<0||target>=screens.length)return;
    const next=[...screens];
    [next[index],next[target]]=[next[target],next[index]];
    screens=next;
    announcement=`${label}, position ${target+1} of ${next.length}.`;
    await tick();
    button.focus();
  }
</script>

<fieldset aria-describedby={describedby}>
  <legend>{label}</legend>
  <ol role="list">
    {#each rows as screen (screen.id)}
      {@const position=screens.indexOf(screen.id)}
      <li>
        <button type="button" class="screen" class:chosen={position>=0} aria-pressed={position>=0}
          aria-label={screen.label} aria-describedby={position>=0?`${id}-${screen.id}-position`:undefined}
          onclick={()=>toggle(screen.id)}>
          <span class="check" aria-hidden="true">{#if position>=0}<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 8 3 3 7-7"/></svg>{/if}</span>
          {#if position>=0}<span class="position" aria-hidden="true">{position+1}.</span>{/if}
          <span>{screen.label}</span>
        </button>
        {#if position>=0}<span class="sr-only" id={`${id}-${screen.id}-position`}>Position {position+1} of {screens.length}</span>{/if}
        {#if position>=0&&screens.length>1}
          <div class="reorder">
            <button class="quiet" type="button" aria-label={`Move ${screen.label} earlier`}
              aria-disabled={position===0} onclick={event=>move(position,-1,screen.label,event.currentTarget)}>Earlier</button>
            <button class="quiet" type="button" aria-label={`Move ${screen.label} later`}
              aria-disabled={position===screens.length-1} onclick={event=>move(position,1,screen.label,event.currentTarget)}>Later</button>
          </div>
        {/if}
      </li>
    {/each}
  </ol>
  <span class="sr-only" role="status">{announcement}</span>
</fieldset>

<style>
  fieldset { border:0;padding:0;margin:0;min-width:0; }
  legend { padding:0;margin-bottom:8px;font-size:13px;font-weight:600; }
  ol { list-style:none;padding:0;margin:0;max-width:560px; }
  li { display:flex;align-items:center;gap:4px;padding:4px 0;border-bottom:1px solid var(--line); }
  .screen { flex:1;min-width:0;min-height:44px;justify-content:flex-start;text-align:left;gap:8px;overflow-wrap:anywhere; }
  .chosen { background:var(--accent-soft);border-color:var(--accent);color:#066f75; }
  .check { display:grid;place-items:center;flex:0 0 16px;height:16px;border:1px solid var(--control-line);border-radius:3px;line-height:1; }
  .chosen .check { background:#066f75;border-color:#066f75;color:white; }
  .position { font-variant-numeric:tabular-nums; }
  .reorder { display:flex;flex-shrink:0; }
  .reorder button { font-size:12px;min-height:44px;padding:8px; }
  .reorder [aria-disabled="true"] { opacity:.55;cursor:default; }
  @media(max-width:380px) {
    .screen { padding-inline:8px; }
    .reorder button { padding-inline:5px; }
  }
</style>
