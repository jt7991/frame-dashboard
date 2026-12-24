<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { editorPB as pb, errorMessage } from '../../lib/pb';
  let token=$state('');let email=$state('');let password=$state('');let passwordConfirm=$state('');
  let busy=$state(false);let error=$state('');let ready=$state(false);
  onMount(()=>{token=window.location.hash.slice(1);ready=true;});
  async function accept(event:SubmitEvent){
    event.preventDefault();busy=true;error='';
    try{
      const result=await pb.send('/api/frame/household/accept',{method:'POST',body:{token,email,password,passwordConfirm}});
      pb.authStore.save(result.token,result.record);password='';passwordConfirm='';
      await goto('/editor/photos',{replace:true});
    }catch(e){error=errorMessage(e);}finally{busy=false;}
  }
</script>

<svelte:head><title>Join household · Frame Dashboard</title><meta name="robots" content="noindex,nofollow"/><meta name="referrer" content="no-referrer"/></svelte:head>
<main>
  <a class="brand" href="/editor">Frame Dashboard</a>
  <section>
    <h1>Join your household</h1>
    <p>Create your own account to upload photos and help manage all current and future frames. You can also edit albums, publish layouts and manage displays and integrations.</p>
    {#if ready && !/^[a-zA-Z0-9]{64}$/.test(token)}
      <p role="alert">This invite link is incomplete. Ask the household owner for a new link.</p>
    {:else}
      <form onsubmit={accept}>
        <label>Email<input type="email" autocomplete="email" required maxlength="254" bind:value={email}/></label>
        <label>Password<input type="password" autocomplete="new-password" required minlength="8" maxlength="72" bind:value={password}/></label>
        <p class="hint">Use at least 8 characters.</p>
        <label>Confirm password<input type="password" autocomplete="new-password" required minlength="8" maxlength="72" bind:value={passwordConfirm}/></label>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <button class="primary" disabled={busy||!ready}>{busy?'Joining household…':'Create account & join'}</button>
      </form>
      <p class="hint">This private invite works once and expires after 24 hours. Already used or expired? Ask the owner for a new link. Use an email that does not already have an editor account.</p>
    {/if}
    <a href="/editor">Back to sign in</a>
  </section>
</main>

<style>
  main{max-width:520px;margin:auto;padding:40px 24px 64px;}
  .brand{display:inline-block;color:var(--ink);font-weight:650;font-size:20px;letter-spacing:-.03em;text-decoration:none;margin-bottom:56px;}
  h1{font-size:36px;line-height:1.15;font-weight:600;letter-spacing:-.035em;margin:0 0 20px;}
  p{color:var(--muted);line-height:1.6;}form{margin:28px 0 20px;}
  label{display:grid;gap:8px;font-size:14px;margin:20px 0;}input{width:100%;min-height:44px;}
  button{width:100%;min-height:46px;margin-top:8px;}.hint{font-size:13px;}form .hint{margin-top:-12px;}
  .error{color:#a12b2b;}section>a{display:inline-block;margin-top:16px;}
  @media(max-width:600px){main{padding-top:28px;}.brand{margin-bottom:36px;}h1{font-size:30px;}}
</style>
