<script lang="ts">
  import {onMount} from 'svelte';
  import {editorPB,errorMessage} from './pb';
  import type {Widget} from './layout';
  import type {CalendarAccount,CalendarChoice} from './calendar';

  type CalendarSelection=NonNullable<Widget['settings']['calendars']>[number];
  let {settings=$bindable(),onconnect,saveBeforeConnect}:{
    settings:Widget['settings'];
    onconnect:(account?:CalendarAccount)=>Promise<void>;
    saveBeforeConnect:boolean;
  }=$props();

  const limit=8;
  const calendarView=$derived(settings.calendarView ?? 'agenda');
  const selectionCount=$derived(settings.calendars?.length ?? 0);
  const componentId=$props.id();
  const timezoneErrorId=componentId+'-timezone-error';
  const legacyGroup:CalendarAccount={id:'',label:'Google account',status:'connected',legacy:true};
  let calendars=$state<CalendarChoice[]>([]);
  let accounts=$state<CalendarAccount[]>([]);
  let configured=$state<boolean|null>(null);
  let loading=$state(true);
  let statusError=$state('');
  let listError=$state('');
  let timezoneError=$state('');
  let connectError=$state('');
  let connecting=$state(false);

  const listCurrent=$derived(!loading && configured===true && !listError);
  const legacyAccount=$derived(accounts.find(account=>account.legacy));
  const groups=$derived(calendars.some(choice=>!choice.connection) && !legacyAccount ? [...accounts,legacyGroup] : accounts);
  const unmatched=$derived((settings.calendars ?? []).filter(selection=>!calendars.some(choice=>matches(selection,choice))));
  const emptyPicker=$derived(!groups.length);

  function matches(selection:CalendarSelection,choice:CalendarChoice){
    return selection.id===choice.id && (selection.connection===choice.connection || !selection.connection && choice.legacy);
  }

  async function load(){
    loading=true;
    statusError='';
    listError='';
    const [status,list]=await Promise.allSettled([
      editorPB.send<{configured:boolean;accounts:CalendarAccount[]}>('/api/frame/calendar/status',{requestKey:null}),
      editorPB.send<{calendars:CalendarChoice[];accounts?:CalendarAccount[]}>('/api/frame/calendar/calendars',{requestKey:null}),
    ]);
    configured=status.status==='fulfilled' ? status.value.configured : null;
    if(status.status==='rejected')statusError=errorMessage(status.reason);
    if(list.status==='fulfilled')calendars=list.value.calendars;
    else if(configured!==false)listError=errorMessage(list.reason);
    if(configured===false)calendars=[];
    accounts=(list.status==='fulfilled' ? list.value.accounts : undefined)
      ?? (status.status==='fulfilled' ? status.value.accounts : accounts);
    loading=false;
  }

  onMount(()=>{void load();});

  async function connect(account?:CalendarAccount){
    if(connecting || configured!==true)return;
    connecting=true;
    connectError='';
    try{
      await onconnect(account);
    }catch(error){
      connectError=errorMessage(error);
    }finally{
      connecting=false;
    }
  }

  function toggle(choice:CalendarChoice,checked:boolean){
    const selections=settings.calendars ?? [];
    if(!checked)settings.calendars=selections.filter(selection=>!matches(selection,choice));
    else if(selections.length<limit && !selections.some(selection=>matches(selection,choice))){
      settings.calendars=[...selections,{id:choice.id,color:choice.color,...(choice.connection ? {connection:choice.connection} : {})}];
    }
  }

  function setTimezone(event:Event & {currentTarget:HTMLInputElement}){
    const timezone=event.currentTarget.value;
    try{
      new Intl.DateTimeFormat('en',{timeZone:timezone});
      settings.timezone=timezone;
      timezoneError='';
    }catch{
      timezoneError='Enter a valid IANA timezone, such as America/New_York.';
    }
  }
</script>

{#snippet addAccount()}
  {#if configured===true}
    <div class="add-account">
      {#if emptyPicker}<p class="hint">Frame Dashboard uses read-only access to show events from the calendars you choose.</p>{/if}
      <button type="button" class:primary={emptyPicker} disabled={loading || connecting || groups.length>=limit} onclick={()=>connect()}>
        {emptyPicker ? 'Connect Google Calendar' : 'Add Google account'}
      </button>
      {#if groups.length>=limit}<p class="hint">Eight Google accounts connected. Manage accounts in Integrations.</p>{/if}
    </div>
  {/if}
{/snippet}

<fieldset class="picker">
  <legend>Calendars <span class="hint">· {selectionCount} of {limit}</span></legend>
  {#if loading}<p role="status">Loading calendars…</p>{/if}
  {#if configured===false}
    <p role="status">Google Calendar is not configured on this server. Ask the server owner to complete setup.</p>
  {/if}
  {#if statusError}<p class="error" role="alert">Could not check Google Calendar setup. {statusError}</p>{/if}
  {#if listError}<p class="error" role="alert">Could not load the calendar list. {listError}</p>{/if}
  {#if saveBeforeConnect && configured===true}<p class="hint">{emptyPicker?'Your draft will be saved before you continue to Google.':'Adding or reconnecting an account saves your draft first.'}</p>{/if}
  {#if emptyPicker}{@render addAccount()}{/if}
  {#if connecting}<p role="status">Preparing to open Google…</p>{/if}
  {#if connectError}<p class="error" role="alert">Could not continue to Google. {connectError}</p>{/if}

  {#each groups as account (account.id)}
    {@const choices=calendars.filter(choice=>(choice.connection || legacyAccount?.id || '')===account.id)}
    <section class="account-calendars" aria-label={`Calendars from ${account.label}`}>
      <div class="account-header">
        <div>
          <h3>{account.label}</h3>
          {#if account.account && account.account!==account.label}<p class="hint">{account.account}</p>{/if}
        </div>
        {#if configured===true && account.id}
          <button type="button" disabled={loading || connecting} aria-label={`Reconnect ${account.label}`} onclick={()=>connect(account)}>Reconnect</button>
        {/if}
      </div>
      {#if !loading && configured!==false && account.status==='reconnect'}
        <p>Reconnect this account to load its calendars.</p>
      {:else if !loading && account.status==='error'}
        <p>Could not load calendars for this account. Refresh calendars or reconnect.</p>
      {:else if listCurrent && !choices.length}
        <p class="hint">No calendars found for this account.</p>
      {/if}
      {#each choices as choice (choice.id)}
        {@const selected=settings.calendars?.find(selection=>matches(selection,choice))}
        <div class="calendar-row">
          <label class="checkbox">
            <input type="checkbox" checked={Boolean(selected)} disabled={connecting || !selected && selectionCount>=limit} onchange={event=>toggle(choice,event.currentTarget.checked)}/>
            <span>{choice.label}</span>
          </label>
          {#if selected}
            <input type="color" aria-label={`Color · ${choice.label}`} value={selected.color} disabled={connecting} oninput={event=>selected.color=event.currentTarget.value}/>
          {/if}
        </div>
      {/each}
    </section>
  {/each}

  {#each unmatched as selection}
    {@const account=groups.find(account=>selection.connection ? account.id===selection.connection : account.legacy)}
    {@const unavailable=listCurrent && (!account || account.status==='connected')}
    <div class="saved-calendar">
      <p>
        {unavailable ? 'Calendar unavailable' : 'Saved calendar'} · {selection.id} ·
        {#if account}{account.label}{account.account && account.account!==account.label ? ` (${account.account})` : ''}
        {:else if selection.connection}Google account ({selection.connection})
        {:else}Existing Google account{/if}
      </p>
      <button type="button" disabled={connecting} onclick={()=>settings.calendars=settings.calendars?.filter(item=>item!==selection)}>Remove selection</button>
    </div>
  {/each}

  <div class="picker-actions">
    {#if !emptyPicker}{@render addAccount()}{/if}
    <button type="button" onclick={load} disabled={loading || connecting}>{statusError || listError ? 'Retry loading calendars' : 'Refresh calendars'}</button>
  </div>
</fieldset>

<div class="display-settings">
  <label class="field">Calendar view
    <select aria-label="Calendar view" value={calendarView} disabled={connecting} onchange={event=>settings.calendarView=event.currentTarget.value as typeof calendarView}>
      <option value="agenda">Agenda · next 7 days</option>
      <option value="day">Day · today</option>
      <option value="week">Week · Monday–Sunday</option>
    </select>
  </label>
  {#if calendarView==='week'}<p class="hint">Week views work best in wide widgets.</p>{/if}
  <label class="field">Calendar timezone
    <input aria-label="Calendar timezone" value={settings.timezone} placeholder="America/New_York" disabled={connecting} aria-invalid={Boolean(timezoneError)} aria-describedby={timezoneError ? timezoneErrorId : undefined} onchange={setTimezone}/>
  </label>
  {#if timezoneError}<p class="error" id={timezoneErrorId} role="alert">{timezoneError}</p>{/if}
  <p class="hint">Timed events use this timezone. All-day events stay on their calendar date.</p>
</div>

<style>
  .picker { border:0; padding:0; margin:0; min-width:0; }
  legend { font-size:14px; font-weight:650; margin-bottom:10px; padding:0; }
  legend .hint { font-weight:400; }
  p { font-size:12px; line-height:1.6; margin:0 0 8px; overflow-wrap:anywhere; }
  button { font-size:12px; min-height:44px; max-width:100%; }
  .picker-actions { display:flex; flex-wrap:wrap; align-items:start; gap:8px; margin-top:12px; }
  .add-account p:last-child { margin:8px 0 0; }
  .account-calendars,.saved-calendar { border-top:1px solid var(--line); padding:12px 0; }
  .account-header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; }
  .account-header > div { flex:1 1 110px; min-width:0; }
  .account-header h3 { font-size:13px; font-weight:650; margin:0; overflow-wrap:anywhere; }
  .account-header p { margin:0; }
  .account-header + p { margin:8px 0 0; }
  .calendar-row { display:flex; align-items:center; gap:8px; margin-top:4px; }
  .checkbox { display:flex; align-items:center; flex:1; gap:8px; min-width:0; min-height:44px; font-size:12px; line-height:1.5; overflow-wrap:anywhere; }
  .checkbox input { margin:0; }
  input[type=color] { width:44px; height:44px; padding:6px; flex:none; }
  .display-settings { border-top:1px solid var(--line); margin-top:20px; padding-top:16px; }
  .field { display:grid; gap:8px; font-size:12px; margin:0 0 8px; }
  .field + .field { margin-top:16px; }
  .field input,.field select { width:100%; min-width:0; }
</style>
