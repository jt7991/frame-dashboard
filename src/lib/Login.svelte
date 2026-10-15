<script lang="ts">
  import { editorPB as pb, errorMessage } from './pb';
  let email = $state(''); let password = $state(''); let busy = $state(false); let error = $state('');
  async function signIn(event: SubmitEvent) {
    event.preventDefault(); busy = true; error = '';
    try { await pb.collection('users').authWithPassword(email, password); password = ''; }
    catch { error = 'Could not sign in. Check your email and password, then try again.'; }
    finally { busy = false; }
  }
</script>
<main class="login-shell">
  <section class="login-intro"><div class="brand">Frame Dashboard<span>Make it yours.</span></div><div><h1>A place for<br />your everyday.</h1><p>Arrange the useful things.<br />Make room for your favorite moments.<br />Send it all to your screen.</p></div><p class="intro-footer">Your content. Your surfaces. Your home.</p></section>
  <section class="login-form"><form onsubmit={signIn}><h2>Welcome home.</h2><p>Sign in to your dashboard editor.</p><label>Email<input type="email" autocomplete="username" required bind:value={email} /></label><label>Password<input type="password" autocomplete="current-password" required bind:value={password} /></label>{#if error}<p class="error" role="alert">{error}</p>{/if}<button class="primary" disabled={busy} type="submit">{busy ? 'Signing in…' : 'Open your workspace'}</button><p class="setup-help">First time? Create your editor account using the setup instructions in the project README.</p></form></section>
</main>
<style>
  .login-shell { min-height:100vh; display:grid; grid-template-columns:1fr 1fr; }
  .login-intro { background:#173746; color:#fff; padding:clamp(32px,5vw,80px); display:flex; flex-direction:column; justify-content:space-between; gap:64px; }
  .brand { font-weight:650; font-size:20px; letter-spacing:-.03em; }
  .brand span { display:block; margin-top:7px; font-size:13px; font-weight:400; color:#acd4d7; letter-spacing:0; }
  h1 { font-size:clamp(42px,5vw,76px); line-height:1.1; font-weight:500; letter-spacing:-.04em; margin:0 0 28px; }
  .login-intro p { font-size:18px; line-height:1.8; color:#d6e5ea; }
  .login-intro .intro-footer { font-size:13px; color:#acd4d7; }
  .login-form { display:grid; place-items:center; padding:32px; }
  form { width:100%; max-width:370px; }
  h2 { font-size:32px; font-weight:550; margin:0 0 12px; letter-spacing:-.035em; }
  form > p { color:var(--muted); line-height:1.6; margin-bottom:32px; }
  label { display:grid; gap:8px; font-size:14px; margin:20px 0; }
  input { width:100%; }
  button { width:100%; margin-top:8px; min-height:46px; }
  form .setup-help { font-size:12px; margin-top:24px; }
  @media(max-width:700px) { .login-shell { grid-template-columns:1fr; } .login-intro { padding:28px; gap:24px; } h1 { font-size:36px; margin-bottom:12px; } .login-intro p:not(.intro-footer),.intro-footer { display:none; } .login-form { padding:36px 24px; } }
</style>
