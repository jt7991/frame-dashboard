<script lang="ts">
  import {onMount} from 'svelte';
  import {editorPB,errorMessage} from './pb';
  import type {CalendarAccount} from './calendar';
  let {onconnect,saveBeforeConnect}:{
    onconnect:(account?:CalendarAccount,label?:string)=>Promise<void>;
    saveBeforeConnect:boolean;
  }=$props();
  let accounts=$state<CalendarAccount[]>([]),status=$state('loading'),configured=$state(false),busy=$state(false),message=$state(''),label=$state('');
  async function load(){
    try{const r=await editorPB.send<{status:string;configured:boolean;accounts:CalendarAccount[]}>('/api/frame/calendar/status',{});accounts=r.accounts;status=r.status;configured=r.configured;}
    catch(e){message=errorMessage(e);status='error';}
  }
  onMount(()=>{void load();});
  async function connect(account?:CalendarAccount){
    busy=true;message='';
    try{await onconnect(account,label);}
    catch(e){message=errorMessage(e);}finally{busy=false;}
  }
  async function disconnect(account:CalendarAccount){
    busy=true;message='';
    try{const r=await editorPB.send<{revoked:boolean}>('/api/frame/calendar/connection/'+encodeURIComponent(account.id),{method:'DELETE'});message=r.revoked?`${account.label} disconnected. Its credentials and affected event caches were removed.`:`${account.label} disconnected locally. Remove Frame Dashboard access in that Google account’s permissions to finish revocation.`;await load();}
    catch(e){message=errorMessage(e);}finally{busy=false;}
  }
</script>
<section aria-label="Google Calendar connections">
  <h2>Google Calendar</h2>
  <p>Connect personal, work and family Google accounts separately. Combine up to eight calendars in a widget or photo screen, each with its own color.</p>
  {#if status==='loading'}<p role="status">Checking connections…</p>{:else if status==='error'}<p>Connections unavailable.</p><button disabled={busy} onclick={load}>Retry connections</button>{:else if !accounts.length}<p>Not connected</p>{/if}
  {#if !configured&&status!=='loading'}<p>Server setup required: configure the Google OAuth client, encryption key, public HTTPS origin and production consent screen. See docs/google-calendar.md.</p>{/if}
  {#if saveBeforeConnect && configured}<p class="hint">Connecting or reconnecting saves your draft before Google opens. It won’t publish changes.</p>{/if}
  <div class="account-list">
    {#each accounts as account (account.id)}
      <section class="account" aria-label={account.label}>
        <h3>{account.label}</h3>
        {#if account.account&&account.account!==account.label}<p class="account-identity">{account.account}</p>{/if}
        <p class="account-status">{account.status==='connected'?'Connected · read-only access':'Reconnect required'}</p>
        <div class="account-actions">
          <button disabled={!configured||busy} aria-label={`Reconnect ${account.label}`} onclick={()=>connect(account)}>Reconnect</button>
          <button disabled={busy} aria-label={`Disconnect and revoke ${account.label}`} onclick={()=>disconnect(account)}>Disconnect and revoke access</button>
        </div>
      </section>
    {/each}
  </div>
  <div class="add-account">
    <label>Name for new account <span class="hint">Optional · Personal, Work, or a family member</span><input aria-label="Name for new account" maxlength="80" bind:value={label} placeholder="Work" disabled={busy}/></label>
    <button class="primary" disabled={!configured||busy||status==='loading'||status==='error'||accounts.length>=8} onclick={()=>connect()}>{accounts.length?'Add Google account':'Connect Google Calendar'}</button>
    {#if accounts.length>=8}<p class="hint">Eight Google accounts connected. Remove one to add another.</p>{/if}
  </div>
  <p class="hint">Choose the account on Google’s sign-in screen. Work accounts may require your administrator to approve read-only access. Each account’s owner must authorize it.</p>
  <p class="hint">Adding an account keeps existing connections. Reconnect updates only that account. Displays receive cached events only; calendar selection changes reach them after publishing.</p>
  {#if message}<p role="status">{message}</p>{/if}
</section>
<style>
  section{margin-top:32px}h2{font-size:22px;font-weight:600;margin:0 0 18px}p{line-height:1.7;max-width:65ch}.hint{font-size:12px;color:var(--muted)}button{margin:0 8px 8px 0}
  .account-list{max-width:720px}.account{border-top:1px solid var(--line);padding:22px 0;margin:0}.account h3{font-size:16px;margin:0;overflow-wrap:anywhere}.account-identity{font-size:12px;margin:4px 0;color:var(--muted);overflow-wrap:anywhere}.account-status{margin:6px 0 14px;font-size:13px}.account-actions{display:flex;flex-wrap:wrap;gap:8px}.account-actions button{margin:0;min-height:44px}.add-account{border-top:1px solid var(--line);padding-top:22px;max-width:720px}label{display:grid;gap:8px;max-width:400px;font-size:13px;margin-bottom:16px}input{width:100%;min-width:0}
</style>
