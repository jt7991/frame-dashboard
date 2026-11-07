<script lang="ts">
  import { onMount } from 'svelte';
  import type PocketBase from 'pocketbase';
  import { displayPB, type RecordModel } from './pb';
  import DoorVideo from './DoorVideo.svelte';
  import DoorControls from './DoorControls.svelte';
  let { pb = displayPB, surfaceId = '', onshowing }: {pb?:PocketBase;surfaceId?:string;onshowing?:(showing:boolean)=>void} = $props();
  let requestedId = '';
  let requestCamera = $state<(requestId:string)=>void>(()=>{});
  const editor = $derived(pb!==displayPB);
  const backLabel = $derived(editor?'Back to editor':'Back to dashboard');
  let event = $state<RecordModel | null>(null);
  let readyEventId = $state('');
  $effect(()=>{onshowing?.(Boolean(event && readyEventId===event.id));});
  let controls: {dismissPending:()=>void};
  const dismissedRequests = new Set<string>();
  function suppressRequest(requestId:string) {
    dismissedRequests.add(requestId);
    if (event?.requestId===requestId) setEvent(null);
  }
  function setEvent(next:RecordModel|null) {
    if (!next || next.id !== event?.id) readyEventId = '';
    event = next;
  }
  onMount(() => {
    let disposed = false, loading = false, subscribing = false;
    let lastCheck = 0, requestUntil = 0;
    let unsubscribe: (()=>void) | undefined;
    const identity = () => {
      const record=pb.authStore.record;
      if (!pb.authStore.isValid || !record) return '';
      if (!editor && record.collectionName==='devices') return `devices:${record.id}:${record.dashboard}`;
      return editor && record.collectionName==='users' && surfaceId ? `users:${record.id}:${surfaceId}` : '';
    };
    let deviceIdentity = identity();
    const dismissed = new Set<string>();
    async function load() {
      if (disposed || loading) return;
      if (!identity() || (editor && !requestedId)) { setEvent(null); return; }
      loading = true;
      lastCheck = Date.now();
      const currentIdentity=identity(), currentRequest=requestedId;
      try {
        let filter=pb.filter('expiresAt > {:now} && state != "ended"',{now:new Date().toISOString().replace('T',' ')});
        if (editor) filter+=' && '+pb.filter('dashboard = {:dashboard} && kind = "manual" && requestId = {:requestId}',{dashboard:surfaceId,requestId:currentRequest});
        const result = await pb.collection('door_events').getList(1,1,{
          filter,
          sort:'-occurredAt',requestKey:null,
        });
        if (!disposed && currentIdentity===identity() && currentRequest===requestedId) setEvent(result.items.find(record=>!dismissed.has(record.id) && !dismissedRequests.has(record.requestId)) || null);
      } catch (error) {
        if (!disposed && currentIdentity===identity() && ([401,403].includes((error as {status:number}).status) || !pb.authStore.isValid)) setEvent(null);
      } finally { loading = false; }
    }
    async function subscribe() {
      if (!identity() || unsubscribe || subscribing) return;
      subscribing = true;
      try {
        const remove = await pb.collection('door_events').subscribe('*',()=>void load());
        if (disposed) remove(); else unsubscribe = remove;
      } catch { } finally { subscribing = false; }
    }
    const removeAuth = pb.authStore.onChange(()=>{
      const nextIdentity = identity();
      if (nextIdentity !== deviceIdentity) {
        setEvent(null);requestedId='';dismissedRequests.clear();dismissed.clear();unsubscribe?.();unsubscribe=undefined;deviceIdentity=nextIdentity;
      }
      void load();void subscribe();
    });
    void load(); void subscribe();
    requestCamera = requestId => { requestedId=requestId;requestUntil=Date.now()+30000;void load(); };
    const poll = setInterval(()=>{
      if (event || (requestedId && Date.now()<requestUntil) || !pb.realtime.isConnected || Date.now()-lastCheck>=15000) void load();
      void subscribe();
    },2000);
    const expiry = setInterval(()=>{
      if (event && (Date.parse(event.expiresAt)<=Date.now() || !pb.authStore.isValid)) setEvent(null);
    },500);
    const dismiss = () => { controls?.dismissPending();if (event) { dismissed.add(event.id); setEvent(null); } };
    const keydown = (key:KeyboardEvent) => { if (key.key==='Escape') dismiss(); };
    window.addEventListener('keydown',keydown);
    dismissAlert = dismiss;
    return () => { disposed=true;clearInterval(poll);clearInterval(expiry);unsubscribe?.();removeAuth();window.removeEventListener('keydown',keydown); };
  });
  let dismissAlert = $state(() => {});
</script>

{#if event}
  <section class="door-alert" class:ready={readyEventId===event.id} aria-label={event.kind==='manual'?'Door camera live view':'Someone is at the door'}>
    <h1 class="sr-only">{event.kind==='manual'?`${event.camera==='bottom'?'Bottom':'Top'} door camera.`:event.kind==='ring'?'Someone rang the doorbell.':'Someone is at the door.'}</h1>
    {#key event.id}<DoorVideo {pb} eventId={event.id} onframe={id=>readyEventId=id}/>{/key}
    <button class="dismiss" onclick={dismissAlert} aria-label={backLabel} title={backLabel}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
  </section>
{/if}
<DoorControls {pb} {surfaceId} bind:this={controls!} onrequest={editor?requestCamera:undefined} onsuppress={suppressRequest} activeCamera={event?.camera || ''} showing={!!event && readyEventId===event.id} />

<style>
  .door-alert { position:fixed; inset:0; z-index:100; background:transparent; color:#fff; padding:0; overflow:hidden; pointer-events:none; }
  .door-alert.ready { background:#000; pointer-events:auto; }
  .dismiss { position:absolute; z-index:2; top:max(12px,env(safe-area-inset-top)); right:max(12px,env(safe-area-inset-right)); display:grid; place-items:center; width:48px; height:48px; padding:0; border:0; border-radius:6px; background:#0009; color:#fff; pointer-events:auto; }
  .dismiss:hover { background:#000c; }
</style>
