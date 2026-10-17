<script lang="ts">
  import { onMount } from 'svelte';
  import type PocketBase from 'pocketbase';
  import { displayPB } from './pb';
  type Camera = 'top' | 'bottom';
  interface Command { id:string; camera:Camera; state:string; expiresAt:string; event:string }
  let { activeCamera = '', showing = false, onsuppress, onrequest, pb = displayPB, surfaceId = '' }: {
    activeCamera?:string; showing?:boolean; onsuppress?:(requestId:string)=>void; onrequest?:(requestId:string)=>void; pb?:PocketBase; surfaceId?:string;
  } = $props();
  let configured = $state(false);
  let pending = $state<Camera | ''>('');
  let submitting = $state(false);
  let message = $state('');
  let failed = $state(false);
  let openCamera: (camera:Camera)=>void = () => {};
  let cancelPending = () => {};
  export function dismissPending() { cancelPending(); }
  onMount(() => {
    let disposed = false, checking = false;
    let generation = 0, lastStatus = 0, messageUntil = 0;
    let submission = 0;
    let latestRequestId = '';
    let command:Command | undefined;
    const requests = new Set<AbortController>();
    const identity = () => {
      const record=pb.authStore.record;
      if (!pb.authStore.isValid || !record) return '';
      if (record.collectionName==='devices') return `devices:${record.id}:${record.dashboard}`;
      return record.collectionName==='users' && surfaceId ? `users:${record.id}:${surfaceId}` : '';
    };
    let deviceIdentity = identity();
    async function send<T>(path:string, method = 'GET', body?:Record<string,string>):Promise<T> {
      const controller = new AbortController();
      requests.add(controller);
      const timeout = setTimeout(()=>controller.abort(),6000);
      try { return await pb.send<T>(path,{method,body,signal:controller.signal,requestKey:null}); }
      finally { clearTimeout(timeout);requests.delete(controller); }
    }
    function feedback(text:string, error = false) {
      message = text;failed = error;messageUntil = Date.now()+10000;
    }
    function reset() {
      generation++;command=undefined;latestRequestId='';pending='';submitting=false;submission=0;configured=false;message='';failed=false;lastStatus=0;
      for (const controller of requests) controller.abort();
    }
    cancelPending = () => {
      if (latestRequestId) onsuppress?.(latestRequestId);
      generation++;command=undefined;pending='';message='';
    };
    async function status() {
      const current = deviceIdentity;
      lastStatus = Date.now();
      try {
        const query = pb.authStore.record?.collectionName==='users' ? `?dashboard=${encodeURIComponent(surfaceId)}` : '';
        const result = await send<{configured:boolean;online:boolean}>('/api/frame/door-view'+query);
        if (!disposed && current === deviceIdentity) configured = result.configured;
      } catch { }
    }
    openCamera = camera => {
      if (disposed || !deviceIdentity || submitting || pending === camera) return;
      const attempt = ++generation;
      const requestId = crypto.randomUUID();
      latestRequestId = requestId;
      onrequest?.(requestId);
      submission=attempt;submitting=true;command=undefined;pending=camera;
      feedback(`Opening ${camera} camera…`);
      const body:Record<string,string> = {camera,requestId};
      if (pb.authStore.record?.collectionName==='users') body.dashboard=surfaceId;
      void send<Command>('/api/frame/door-view','POST',body).then(result=>{
        if (!disposed && attempt === generation) command=result;
      }).catch((error:unknown)=>{
        if (disposed || attempt !== generation) return;
        pending = '';
        const code = (error as {status?:number}).status;
        feedback(code===503 ? 'Start or update the Windows bridge, then try again.'
          : code===429 ? 'Wait a moment, then try the camera again.'
          : code===401 || code===403 ? pb.authStore.record?.collectionName==='users' ? 'Sign in again to open the camera.' : 'Pair this display again to open the camera.'
          : 'Could not open the camera. Check the connection and try again.',true);
      }).finally(()=>{
        if (submission === attempt) { submission=0;submitting=false; }
      });
    };
    async function tick() {
      if (disposed || checking || !deviceIdentity) return;
      checking = true;
      const attempt = generation;
      try {
        if (command) {
          const result = await send<Command>(`/api/frame/door-view/${command.id}`);
          if (disposed || attempt !== generation) return;
          command = result;
          if (['streaming','failed','superseded','ended'].includes(result.state)) {
            command=undefined;pending='';
            if (result.state==='failed') feedback('The camera did not start. Check the Windows bridge and try again.',true);
            else message='';
          }
        } else if (Date.now()-lastStatus>=15000) await status();
      } catch (error:unknown) {
        if (!disposed && attempt === generation && [401,403,404].includes((error as {status:number}).status)) {
          command=undefined;pending='';feedback('Camera request unavailable. Try again.',true);
        } else if (!disposed && attempt === generation && command && Date.parse(command.expiresAt)<=Date.now()) {
          command=undefined;pending='';feedback('Could not check the camera. Check the connection and try again.',true);
        }
      } finally {
        checking=false;
        if (!pending && Date.now()>messageUntil) message='';
      }
    }
    const removeAuth = pb.authStore.onChange(()=>{
      const next = identity();
      if (next !== deviceIdentity) { reset();deviceIdentity=next;void tick(); }
    });
    void tick();
    const timer = setInterval(()=>void tick(),1000);
    return () => { disposed=true;reset();clearInterval(timer);removeAuth(); };
  });
</script>

{#if configured}
  <div class="door-controls" class:showing role="group" aria-label="Door camera">
    <p role={failed?'alert':'status'} class:sr-only={!message}>{message}</p>
    {#each ['top','bottom'] as camera}
      <button type="button" aria-label={`Show ${camera} camera`} title={`Show ${camera} camera`}
        aria-pressed={activeCamera===camera} aria-busy={pending===camera} disabled={submitting || pending===camera}
        onclick={()=>openCamera(camera as Camera)}>
        <span class:selected={activeCamera===camera}>{camera==='top'?'Top':'Bottom'}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .door-controls { position:fixed; z-index:101; left:max(8px,env(safe-area-inset-left)); bottom:max(8px,env(safe-area-inset-bottom)); display:flex; gap:0; color:#fff; }
  .door-controls.showing { bottom:max(64px,env(safe-area-inset-bottom)); }
  button { display:grid; place-items:center; min-width:56px; min-height:44px; padding:4px; border:0; border-radius:4px; background:transparent; color:inherit; font-size:12px; font-weight:400; }
  button span { padding:3px 8px; border:1px solid transparent; border-radius:4px; background:#000b; line-height:1.4; }
  button:hover { background:transparent; }
  button:hover span, button:active span { background:#000e; }
  button:disabled { opacity:1; cursor:wait; }
  button[aria-busy="true"] span { color:#fffc; }
  button .selected { border-color:#fff9; background:#000e; }
  button:focus-visible { outline:2px solid #fff; outline-offset:0; background:#000b; }
  p:not(.sr-only) { position:absolute; bottom:100%; left:4px; width:max-content; max-width:min(320px,calc(100vw - 32px)); margin:0 0 4px; padding:7px 10px; border-radius:4px; background:#000e; color:#fff; font-size:12px; line-height:1.5; }
  .showing p:not(.sr-only) { position:fixed; top:max(12px,env(safe-area-inset-top)); right:76px; bottom:auto; left:auto; max-width:min(320px,calc(100vw - 96px)); }
</style>
