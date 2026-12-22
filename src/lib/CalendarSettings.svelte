<script lang="ts">
  import {onMount} from 'svelte';
  import {editorPB,errorMessage} from './pb';
  import type {Widget} from './layout';
  import type {CalendarAccount,CalendarChoice} from './calendar';
  type CalendarSelection=NonNullable<Widget['settings']['calendars']>[number];
  let {settings=$bindable()}:{settings:Widget['settings']}=$props();
  let calendars=$state<CalendarChoice[]>([]),accounts=$state<CalendarAccount[]>([]),loading=$state(true);
  let fetchError=$state<string|null>(null),timezoneError=$state('');
  const listCurrent=$derived(!loading&&fetchError===null);
  const groups:CalendarAccount[]=$derived(accounts.length?accounts:[{id:'',label:'Google account',status:'connected',legacy:true}]);
  const unmatched=$derived((settings.calendars||[]).filter(selection=>!calendars.some(choice=>matches(selection,choice))));
  function matches(selection:CalendarSelection,choice:CalendarChoice){return selection.id===choice.id&&(selection.connection===choice.connection||!selection.connection&&choice.legacy);}
  async function load(){
    loading=true;
    fetchError=null;
    try{
      const result=await editorPB.send<{calendars:CalendarChoice[];accounts?:CalendarAccount[]}>('/api/frame/calendar/calendars',{});
      calendars=result.calendars;
      accounts=result.accounts||[];
    }catch(e){fetchError=errorMessage(e);}
    finally{loading=false;}
  }
  onMount(()=>{void load();});
  function toggle(c:CalendarChoice,checked:boolean){settings.calendars=checked?[...(settings.calendars||[]),{id:c.id,color:c.color,...(c.connection?{connection:c.connection}:{})}]:(settings.calendars||[]).filter(x=>!matches(x,c));}
</script>
<label>Calendar view<select aria-label="Calendar view" bind:value={settings.calendarView}><option value="agenda">Agenda · next 7 days</option><option value="day">Day · today</option><option value="week">Week · Monday–Sunday</option></select></label>
<label>Calendar timezone<input aria-label="Calendar timezone" value={settings.timezone} placeholder="America/New_York" onchange={e=>{try{new Intl.DateTimeFormat('en',{timeZone:e.currentTarget.value});settings.timezone=e.currentTarget.value;timezoneError='';}catch{timezoneError='Enter a valid IANA timezone, such as America/New_York.';}}}/></label>
{#if timezoneError}<p role="alert">{timezoneError}</p>{/if}
<p class="hint">All-day dates stay on their calendar date. Timed events use this timezone. Week views work best in wide widgets.</p>
<fieldset><legend>Calendars · {settings.calendars?.length||0} of 8</legend>
  {#if loading}
    <p role="status">Loading calendars…</p>
  {:else if fetchError!==null}
    <p role="alert">Could not load the calendar list. {fetchError}</p>
  {:else if !accounts.length&&!calendars.length}
    <p>Connect Google accounts in Integrations to choose calendars.</p>
  {/if}
  {#each groups as account (account.id)}
    {#if accounts.length||calendars.length}<section class="account-calendars" aria-label={`Calendars from ${account.label}`}>
      <h3>{account.label}</h3>
      {#if account.account&&account.account!==account.label}<p>{account.account}</p>{/if}
      {#if listCurrent&&account.status==='reconnect'}<p>Reconnect this account in Integrations.</p>{:else if listCurrent&&account.status==='error'}<p>Could not load calendars for this account. Refresh calendars or reconnect in Integrations.</p>{/if}
      {#each calendars.filter(c=>(c.connection||'')===account.id) as c (c.id)}
        {@const selected=settings.calendars?.find(x=>matches(x,c))}
        <label class="checkbox"><input type="checkbox" checked={Boolean(selected)} disabled={!selected&&(settings.calendars?.length||0)>=8} onchange={e=>toggle(c,e.currentTarget.checked)}/>{c.label}</label>
        {#if selected}<label>Color · {c.label}<input aria-label={`Color · ${c.label}`} type="color" bind:value={selected.color}/></label>{/if}
      {/each}
    </section>{/if}
  {/each}
  {#each unmatched as selection}
    {@const account=groups.find(account=>selection.connection?account.id===selection.connection:account.legacy)}
    {@const unavailable=listCurrent&&(!account||account.status==='connected')}
    <p class="saved-calendar">
      {unavailable?'Calendar unavailable':'Saved calendar'} · {selection.id} ·
      {#if account}{account.label}{account.account&&account.account!==account.label?` (${account.account})`:''}
      {:else if selection.connection}Google account ({selection.connection})
      {:else}Existing Google account{/if}
      <button type="button" onclick={()=>settings.calendars=settings.calendars?.filter(item=>item!==selection)}>Remove selection</button>
    </p>
  {/each}
  <button type="button" onclick={load} disabled={loading}>Refresh calendars</button>
  <p class="hint">Add another personal, work or family account in Integrations. Existing calendar selections keep their account.</p>
</fieldset>
<style>
  label{display:grid;gap:8px;font-size:12px;margin:18px 0}input,select{width:100%;min-width:0}.checkbox{display:flex;align-items:center;gap:10px;line-height:1.5;overflow-wrap:anywhere}.checkbox input{width:auto;flex:none}input[type=color]{height:38px}fieldset{border:0;border-top:1px solid var(--line);padding:18px 0 0;margin:24px 0 0;min-width:0}legend{font-size:12px;padding:0 8px 0 0}p{font-size:12px;line-height:1.7}button{font-size:12px}.account-calendars{border-bottom:1px solid var(--line);margin-bottom:20px;padding-bottom:8px}.account-calendars h3{font-size:13px;font-weight:650;margin:0;overflow-wrap:anywhere}
  .saved-calendar{overflow-wrap:anywhere}
</style>
