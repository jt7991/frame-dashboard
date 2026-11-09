<script lang="ts">
  import { onMount } from 'svelte';
  import { editorPB as pb, errorMessage } from './pb';
  type Household = {isOwner:boolean;members:{id:string;email:string}[];expiresAt:number};
  let household = $state<Household | null>(null);
  let link = $state(''); let busy = $state(false); let error = $state(''); let notice = $state('');
  async function load(){household=await pb.send('/api/frame/household',{});}
  async function refresh(){error='';try{await load();}catch(e){error=errorMessage(e);}}
  onMount(()=>{void refresh();});
  async function invite(){
    busy=true;error='';notice='';
    try{
      const result=await pb.send('/api/frame/household/invites',{method:'POST'});
      link=new URL('/invite',window.location.origin).href+'#'+result.token;
      await load();
    }catch(e){error=errorMessage(e);}finally{busy=false;}
  }
  async function revoke(){
    if(!confirm('Revoke household access? The member will immediately lose access to your surfaces, photos, displays and integrations.'))return;
    busy=true;error='';
    try{await pb.send('/api/frame/household/member',{method:'DELETE'});link='';await load();notice='Household access revoked.';}
    catch(e){error=errorMessage(e);}finally{busy=false;}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(link);notice='Invite link copied. Send it privately to your household member.';}
    catch{notice='Select and copy the invite link above.';}
  }
</script>

<section class="household" aria-labelledby="household-title">
  <header><h2 id="household-title">Household</h2><button onclick={refresh} disabled={busy}>Refresh household</button></header>
  <p>Share editor access with one household member. They can edit and publish all your surfaces, manage photos and displays, and use your integrations.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if !household}{#if !error}<p role="status">Loading household…</p>{/if}
  {:else if !household.isOwner}<p>You have shared editor access. The household owner manages invitations and members.</p>
  {:else}
    {#each household.members as member (member.id)}
      <div class="member-row"><div><strong>{member.email}</strong><span>Editor · household member</span></div><button onclick={revoke} disabled={busy}>Revoke member access</button></div>
    {:else}
      <p>No household member yet.</p>
      <button class="primary" onclick={invite} disabled={busy}>{busy?'Creating invite…':household.expiresAt?'Replace invite link':'Create household invite'}</button>
      {#if household.expiresAt}
        <p class="hint">Invite expires {new Date(household.expiresAt).toLocaleString()}. Creating another link invalidates the previous one.</p>
        {#if link}<div class="invite-link"><label>Private invite link<input readonly value={link} onclick={e=>e.currentTarget.select()}/></label><button onclick={copy}>Copy invite link</button></div>{:else}<p class="hint">The link is shown only when created. Replace it if you need a new copy.</p>{/if}
        <button onclick={revoke} disabled={busy}>Cancel invite</button>
      {/if}
    {/each}
  {/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  <p class="hint">Invite links work once and expire after 24 hours. Send the link yourself. Shared drafts use the latest save; simultaneous edits can overwrite each other.</p>
</section>

<style>
  .household{margin-top:40px;padding-top:24px;border-top:1px solid var(--line);}
  header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}header h2{margin-bottom:0;}
  h2{font-size:24px;letter-spacing:-.03em;font-weight:600;margin:0 0 12px;}
  p{color:var(--muted);line-height:1.6;max-width:65ch;}
  .hint{font-size:13px;}
  .member-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 0;border-block:1px solid var(--line);}
  .member-row div{min-width:0;}.member-row strong{overflow-wrap:anywhere;}.member-row span{display:block;font-size:13px;color:var(--muted);margin-top:6px;}
  .invite-link{display:flex;align-items:end;gap:12px;margin:20px 0;}
  label{display:grid;gap:8px;flex:1;min-width:0;font-size:14px;}input{width:100%;min-width:0;}
  .error{color:#a12b2b;}
  @media(max-width:600px){.member-row,.invite-link{align-items:stretch;flex-direction:column;}.member-row button{align-self:start;}}
</style>
