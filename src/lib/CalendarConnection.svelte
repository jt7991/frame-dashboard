<script lang="ts">
  import {onMount} from 'svelte';
  import {editorPB,errorMessage} from './pb';
  let status=$state('loading'),configured=$state(false),busy=$state(false),message=$state('');
  async function load(){try{const r=await editorPB.send<{status:string;configured:boolean}>('/api/frame/calendar/status',{});status=r.status;configured=r.configured;}catch(e){message=errorMessage(e);status='error';}}
  onMount(()=>{void load();});
  async function connect(){busy=true;message='';try{const r=await editorPB.send<{url:string}>('/api/frame/calendar/connect',{method:'POST'});window.location.assign(r.url);}catch(e){message=errorMessage(e);busy=false;}}
  async function disconnect(){busy=true;try{const r=await editorPB.send<{revoked:boolean}>('/api/frame/calendar/connection',{method:'DELETE'});message=r.revoked?'Disconnected. Cached events and credentials removed.':'Disconnected locally. Remove Frame Dashboard access in your Google Account permissions to finish revocation.';await load();}catch(e){message=errorMessage(e);}finally{busy=false;}}
</script>
<section aria-label="Google Calendar connection">
  <h2>Google Calendar</h2>
  <p>{status==='connected'?'Connected · read-only access':status==='reconnect'?'Reconnect required':status==='loading'?'Checking connection…':'Not connected'}</p>
  <p>Connect once, then add Calendar widgets for agenda, day or week views. Choose up to eight calendars per widget and set their colors. Displays receive cached events only.</p>
  {#if !configured}<p>Server setup required: configure the Google OAuth client, encryption key, public HTTPS origin and production consent screen. See docs/google-calendar.md.</p>{/if}
  <button class="primary" disabled={!configured||busy||status==='loading'} onclick={connect}>{status==='connected'||status==='reconnect'?'Reconnect Google Calendar':'Connect Google Calendar'}</button>
  {#if status==='connected'||status==='reconnect'}<button disabled={busy} onclick={disconnect}>Disconnect and revoke access</button>{/if}
  <p class="hint">No event creation or editing. Reconnecting replaces the connection for all your surfaces. Calendar selection changes reach displays after publishing.</p>
  {#if message}<p role="status">{message}</p>{/if}
</section>
<style>
  section{margin-top:32px}h2{font-size:22px;font-weight:600;margin:0 0 18px}p{line-height:1.7;max-width:65ch}.hint{font-size:12px;color:var(--muted)}button{margin:0 8px 8px 0}
</style>
