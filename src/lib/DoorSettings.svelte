<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { editorPB as pb, errorMessage, type RecordModel } from './pb';
  import deploymentPrompt from '../../public/setup/eufy-deploy.txt?raw';
  import windowsPrompt from '../../public/setup/eufy-windows.txt?raw';
  let { surfaceId }: {surfaceId:string} = $props();
  let bridge = $state<RecordModel | null>(null);
  let credentials = $state('');
  let busy = $state(true);
  let error = $state('');
  let message = $state('');
  let promptsOpen = $state(false);
  const setupPrompts = {deployment:deploymentPrompt,windows:windowsPrompt};
  async function copyPrompt(kind:'deployment'|'windows') {
    try {
      await navigator.clipboard.writeText(setupPrompts[kind]);
      message=kind==='windows'?'Windows setup prompt copied. Paste it into an AI with terminal access on your Windows PC.':'Deployment prompt copied. Paste it into an AI with terminal access to this project.';
    } catch {
      promptsOpen=true;
      await tick();
      const field=document.getElementById(`door-prompt-${kind}`) as HTMLTextAreaElement | null;
      field?.focus();field?.select();
      message='Clipboard access is unavailable. Copy the selected prompt below manually.';
    }
  }
  onMount(() => {
    let disposed = false;
    if (!surfaceId) { busy = false; return; }
    void pb.collection('door_bridges').getList(1,1,{filter:pb.filter('dashboard = {:id}',{id:surfaceId})})
      .then(result=>{if(!disposed)bridge=result.items[0]||null;})
      .catch(reason=>{if(!disposed)error=errorMessage(reason);})
      .finally(()=>{if(!disposed)busy=false;});
    return ()=>{disposed=true;};
  });
  async function create() {
    busy=true;error='';message='';
    try {
      const result=await pb.send(`/api/frame/door-bridges/${surfaceId}`,{method:'POST'});
      bridge=await pb.collection('door_bridges').getOne(result.id);
      credentials=`FRAME_URL=${pb.baseURL}\nFRAME_BRIDGE_EMAIL=${result.email}\nFRAME_BRIDGE_PASSWORD=${result.password}`;
    } catch(reason) {error=errorMessage(reason);} finally {busy=false;}
  }
  async function revoke() {
    if(!bridge||!confirm('Disconnect the doorbell bridge? Active video ends and the Windows bridge will need new credentials.'))return;
    busy=true;error='';
    try{await pb.collection('door_bridges').delete(bridge.id);bridge=null;credentials='';message='Bridge disconnected. Its door video is no longer accessible.';}
    catch(reason){error=errorMessage(reason);}finally{busy=false;}
  }
  async function copy() {
    try{await navigator.clipboard.writeText(credentials);message='Copied. Store these credentials only on your Windows bridge.';}
    catch{message='Select and copy the credentials from the field.';}
  }
</script>

<section class="door-settings" aria-labelledby="door-heading">
  <div class="heading"><h2 id="door-heading">See who’s at the door.</h2><span>Experimental · hardware test required</span></div>
  <p>A doorbell ring or person detection opens a temporary, muted live camera view on this surface’s paired displays, then returns to your dashboard.</p>
  <p>Your T8213 and HomeBase 2 need an always-on Windows bridge with Node 24+ and FFmpeg. Video travels outbound over HTTPS; no router ports need opening. The community Eufy integration may be affected by Eufy service changes.</p>
  <div class="ai-setup">
    <h3>Let an AI handle setup.</h3>
    <p>Use the deployment prompt with an AI on the project machine first. Then use the Windows prompt with an AI that can run commands on your Windows PC. A browser-only chatbot cannot install the relay for you.</p>
    <div class="prompt-actions"><button onclick={()=>copyPrompt('deployment')}>Copy deployment prompt</button><button onclick={()=>copyPrompt('windows')}>Copy Windows setup prompt</button></div>
    <p>These prompts contain no passwords or bridge credentials. Enter secrets privately on your PC, not in the AI chat. Copying a prompt does not connect your camera.</p>
    <details bind:open={promptsOpen}><summary>Read or select the setup prompts</summary><label>Deployment prompt<textarea class="setup-prompt" id="door-prompt-deployment" readonly rows="8" value={deploymentPrompt} spellcheck="false"></textarea></label><label>Windows setup prompt<textarea class="setup-prompt" id="door-prompt-windows" readonly rows="8" value={windowsPrompt} spellcheck="false"></textarea></label></details>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if !surfaceId}<p>Save this surface before connecting a doorbell.</p>
  {:else if busy}<p role="status">Updating doorbell setup…</p>
  {:else if bridge}<div class="bridge"><div><strong>Bridge credentials created</strong><p>This does not confirm a camera connection. Run the Windows bridge’s live test before relying on alerts.</p></div><button class="danger" onclick={revoke}>Disconnect bridge</button></div>
  {:else}<button class="primary" onclick={create}>Create Windows bridge credentials</button>{/if}
  {#if credentials}<div class="credentials"><label>Copy into the Windows bridge’s private .env file<textarea readonly rows="4" value={credentials} onclick={event=>event.currentTarget.select()} spellcheck="false"></textarea></label><button onclick={copy}>Copy credentials</button><p>Shown only during this setup. Treat them like a password. Your Eufy login stays on Windows, never in this dashboard.</p></div>{/if}
  <details><summary>Setup and live-video test</summary><ol><li>Follow <code>docs/eufy-bridge.md</code> in the project to install the Windows relay.</li><li>Add these bridge credentials, your dedicated Eufy account and the doorbell serial to its private configuration.</li><li>Run <code>npm run test:live</code> in the bridge folder with a paired display open. Confirm moving video, not a frozen image.</li><li>Test person detection and a real doorbell ring, then configure Windows startup. The PC must stay awake.</li></ol><p>Video runs for up to 45 seconds per event. Expect camera wake-up and streaming delay. Audio, two-way talk and continuous surveillance are not included. An e-ink display cannot show live video.</p></details>
</section>

<style>
  .door-settings { margin-top:32px; padding-top:28px; border-top:1px solid var(--line); }
  .heading { display:flex; flex-wrap:wrap; align-items:center; gap:12px; }
  h2 { margin:0; font-size:24px; font-weight:600; letter-spacing:-.025em; }
  .heading span { color:var(--muted); font-size:12px; }
  p,li { color:var(--muted); font-size:14px; line-height:1.7; max-width:70ch; }
  .error { color:#8b2e20; }
  .bridge { display:flex; align-items:center; gap:24px; margin:24px 0; }
  .bridge p { margin:6px 0 0; }
  .bridge button { flex:none; }
  .credentials { margin-top:20px; padding:20px; background:var(--accent-soft); border-radius:8px; }
  label { display:grid; gap:8px; font-size:13px; }
  textarea { width:100%; font-family:monospace; overflow-wrap:anywhere; }
  .credentials button { margin-top:12px; }
  .ai-setup { margin:24px 0; }
  h3 { margin:0; font-size:18px; font-weight:600; }
  .prompt-actions { display:flex; flex-wrap:wrap; gap:8px; }
  .ai-setup label { margin-top:16px; }
  textarea.setup-prompt { font-family:inherit; line-height:1.6; }
  details { margin-top:24px; }
  summary { cursor:pointer; color:var(--ink); padding:12px 0; }
  summary:focus-visible { outline:3px solid #c58d28; outline-offset:3px; }
  ol { padding-left:22px; }
  li { margin-bottom:10px; }
  @media(max-width:600px) { .bridge { align-items:start; flex-direction:column; gap:12px; } }
</style>
