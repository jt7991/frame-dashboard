<script lang="ts">
  import { onMount } from 'svelte';
  import { displayPB as pb, type RecordModel } from './pb';
  import DoorVideo from './DoorVideo.svelte';
  let event = $state<RecordModel | null>(null);
  let readyEventId = $state('');
  function setEvent(next:RecordModel|null) {
    if (!next || next.id !== event?.id) readyEventId = '';
    event = next;
  }
  onMount(() => {
    let disposed = false, loading = false, subscribing = false;
    let lastCheck = 0;
    let unsubscribe: (()=>void) | undefined;
    const identity = () => pb.authStore.isValid && pb.authStore.record?.collectionName === 'devices'
      ? `${pb.authStore.record.id}:${pb.authStore.record.dashboard}` : '';
    let deviceIdentity = identity();
    const dismissed = new Set<string>();
    async function load() {
      if (disposed || loading) return;
      if (pb.authStore.record?.collectionName !== 'devices') { setEvent(null); return; }
      loading = true;
      lastCheck = Date.now();
      try {
        const result = await pb.collection('door_events').getList(1,1,{
          filter:pb.filter('expiresAt > {:now} && state != "ended"',{now:new Date().toISOString().replace('T',' ')}),
          sort:'-occurredAt',requestKey:null,
        });
        if (!disposed) setEvent(result.items.find(record=>!dismissed.has(record.id)) || null);
      } catch (error) {
        if ([401,403].includes((error as {status:number}).status) || !pb.authStore.isValid) setEvent(null);
      } finally { loading = false; }
    }
    async function subscribe() {
      if (pb.authStore.record?.collectionName !== 'devices' || unsubscribe || subscribing) return;
      subscribing = true;
      try {
        const remove = await pb.collection('door_events').subscribe('*',()=>void load());
        if (disposed) remove(); else unsubscribe = remove;
      } catch { } finally { subscribing = false; }
    }
    const removeAuth = pb.authStore.onChange(()=>{
      const nextIdentity = identity();
      if (nextIdentity !== deviceIdentity) {
        setEvent(null);unsubscribe?.();unsubscribe=undefined;deviceIdentity=nextIdentity;
      }
      void load();void subscribe();
    });
    void load(); void subscribe();
    const poll = setInterval(()=>{
      if (event || !pb.realtime.isConnected || Date.now()-lastCheck>=15000) void load();
      void subscribe();
    },2000);
    const expiry = setInterval(()=>{
      if (event && (Date.parse(event.expiresAt)<=Date.now() || !pb.authStore.isValid)) setEvent(null);
    },500);
    const dismiss = () => { if (event) { dismissed.add(event.id); setEvent(null); } };
    const keydown = (key:KeyboardEvent) => { if (key.key==='Escape') dismiss(); };
    window.addEventListener('keydown',keydown);
    dismissAlert = dismiss;
    return () => { disposed=true;clearInterval(poll);clearInterval(expiry);unsubscribe?.();removeAuth();window.removeEventListener('keydown',keydown); };
  });
  let dismissAlert = $state(() => {});
</script>

{#if event}
  <section class="door-alert" class:ready={readyEventId===event.id} aria-label="Someone is at the door">
    <h1 class="sr-only">{event.kind==='ring'?'Someone rang the doorbell.':'Someone is at the door.'}</h1>
    {#key event.id}<DoorVideo eventId={event.id} onframe={id=>readyEventId=id}/>{/key}
    <button class="dismiss" onclick={dismissAlert} aria-label="Back to dashboard" title="Back to dashboard"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
  </section>
{/if}

<style>
  .door-alert { position:fixed; inset:0; z-index:100; background:transparent; color:#fff; padding:0; overflow:hidden; pointer-events:none; }
  .door-alert.ready { background:#000; pointer-events:auto; }
  .dismiss { position:absolute; z-index:2; top:max(12px,env(safe-area-inset-top)); right:max(12px,env(safe-area-inset-right)); display:grid; place-items:center; width:48px; height:48px; padding:0; border:0; border-radius:6px; background:#0009; color:#fff; pointer-events:auto; }
  .dismiss:hover { background:#000c; }
</style>
