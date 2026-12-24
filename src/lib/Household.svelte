<script lang="ts">
  import { onMount } from 'svelte';
  import { editorPB as pb, errorMessage } from './pb';
  import Icon from './Icon.svelte';

  type Household = {isOwner:boolean;members:{id:string;email:string}[];expiresAt:number};
  let household = $state<Household | null>(null);
  let link = $state('');
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');
  let canShare = $state(false);
  let linkInput = $state<HTMLInputElement>();

  async function refresh(){
    if(busy)return;
    busy=true;
    error='';
    try{
      const next:Household=await pb.send('/api/frame/household',{});
      if(next.expiresAt!==household?.expiresAt){link='';notice='';}
      household=next;
    }catch(e){error=errorMessage(e);}finally{busy=false;}
  }
  onMount(()=>{
    canShare=typeof navigator.share==='function';
    void refresh();
  });

  async function invite(){
    if(!household)return;
    if(household.expiresAt&&!confirm('Replace this invite? The previous link will stop working.'))return;
    busy=true;error='';notice='';
    try{
      const result=await pb.send('/api/frame/household/invites',{method:'POST'});
      link=new URL('/invite',window.location.origin).href+'#'+result.token;
      household.expiresAt=result.expiresAt;
    }catch(e){error=errorMessage(e);}finally{busy=false;}
  }
  async function revoke(){
    const member=household?.members[0];
    if(!confirm(member ? 'Remove '+member.email+' from all frames? They will immediately lose editor access.' : 'Cancel this invitation? The link will stop working.'))return;
    busy=true;error='';notice='';
    try{
      await pb.send('/api/frame/household/member',{method:'DELETE'});
      link='';
      household={isOwner:true,members:[],expiresAt:0};
      notice=member?'Household access revoked.':'Invitation cancelled.';
    }catch(e){error=errorMessage(e);}finally{busy=false;}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(link);notice='Link copied. Send it privately to the person you want to invite.';}
    catch{linkInput?.focus();linkInput?.select();notice='Copy the selected link and send it privately.';}
  }
  async function share(){
    try{await navigator.share({title:'Frame Dashboard',text:'Join my household to add photos to our frames.',url:link});}
    catch(e){if(!(e instanceof Error && e.name==='AbortError'))notice='Use Copy invite link to share it manually.';}
  }
</script>

<svelte:window onfocus={()=>{if(household?.expiresAt)void refresh();}} />
<section aria-label="Household access">
  {#if error}<p role="alert">{error}</p><button onclick={refresh} disabled={busy}>Try again</button>{/if}
  {#if !household}
    {#if !error}<p role="status">Loading access…</p>{/if}
  {:else if !household.isOwner}
    <h2>You’re an editor on all frames</h2>
    <p>Open Photos to upload pictures or manage albums. Choose a frame in Layout to add photos to its slideshow and publish your changes.</p>
    <p class="hint">Only the household owner can manage invitations.</p>
  {:else}
    <p class="intro">Invite one person to help with <strong>all current and future frames</strong>. They’ll use their own account to upload and delete photos, manage albums, edit and publish layouts, and manage displays and integrations.</p>
    {#each household.members as member (member.id)}
      <div class="row panel">
        <div><strong>{member.email}</strong><span>Editor · All frames</span></div>
        <button class="danger" onclick={revoke} disabled={busy}>Revoke member access</button>
      </div>
      <p class="hint">If you edit the same frame at the same time, the last save wins.</p>
    {:else}
      {#if household.expiresAt}
        <div class="panel">
          <div class="row"><h2>Waiting for them to join</h2><button onclick={refresh} disabled={busy}>Check status</button></div>
          <p>This link works once and expires {new Date(household.expiresAt).toLocaleString()}. Send it privately.</p>
          {#if link}
            <label>Private invite link<input bind:this={linkInput} readonly value={link} onclick={e=>e.currentTarget.select()}/></label>
            <div class="actions">
              {#if canShare}<button class="primary" onclick={share} disabled={busy}>Share invite</button>{/if}
              <button class:primary={!canShare} onclick={copy} disabled={busy}>Copy invite link</button>
            </div>
          {:else}
            <p>For privacy, the link is only shown when you create it. Replace it if you need another copy.</p>
          {/if}
          <div class="actions">
            <button onclick={invite} disabled={busy}>Replace invite link</button>
            <button class="quiet danger" onclick={revoke} disabled={busy}>Cancel invite</button>
          </div>
        </div>
      {:else}
        <button class="primary" onclick={invite} disabled={busy}><Icon name="share" />Create invite link</button>
        <p class="hint">The link works once and expires in 24 hours. You can revoke access here at any time.</p>
      {/if}
    {/each}
  {/if}
  {#if notice}<p role="status">{notice}</p>{/if}
</section>

<style>
  section{max-width:680px;}
  h2{font-size:19px;letter-spacing:-.02em;margin:0;}
  p{color:var(--muted);line-height:1.6;}
  .intro{margin:0 0 24px;}
  strong{color:var(--ink);overflow-wrap:anywhere;}
  .hint,span{font-size:14px;color:var(--muted);}
  span{display:block;margin-top:4px;}
  .panel{background:var(--panel);border:1px solid var(--line);padding:clamp(16px,4vw,24px);border-radius:12px;}
  .row,.actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap;}
  .row{justify-content:space-between;}
  .actions{margin-top:16px;}
  label{display:grid;gap:8px;font-size:14px;font-weight:600;}
  input{width:100%;min-width:0;font-weight:400;}
  [role=alert]{color:#a12b2b;}
  @media(max-width:500px){button{min-height:44px;}.actions button{flex:1 0 auto;}}
</style>
