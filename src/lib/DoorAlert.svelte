<script lang="ts">
  import { onMount } from 'svelte';
  import { displayPB as pb, type RecordModel } from './pb';
  import DoorVideo from './DoorVideo.svelte';
  let event = $state<RecordModel | null>(null);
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
      if (pb.authStore.record?.collectionName !== 'devices') { event = null; return; }
      loading = true;
      lastCheck = Date.now();
      try {
        const result = await pb.collection('door_events').getList(1,1,{
          filter:pb.filter('expiresAt > {:now} && state != "ended"',{now:new Date().toISOString().replace('T',' ')}),
          sort:'-occurredAt',requestKey:null,
        });
        if (!disposed) event = result.items.find(record=>!dismissed.has(record.id)) || null;
      } catch (error) {
        if ([401,403].includes((error as {status:number}).status) || !pb.authStore.isValid) event = null;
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
        event=null;unsubscribe?.();unsubscribe=undefined;deviceIdentity=nextIdentity;
      }
      void load();void subscribe();
    });
    void load(); void subscribe();
    const poll = setInterval(()=>{
      if (event || !pb.realtime.isConnected || Date.now()-lastCheck>=15000) void load();
      void subscribe();
    },2000);
    const expiry = setInterval(()=>{
      if (event && (Date.parse(event.expiresAt)<=Date.now() || !pb.authStore.isValid)) event = null;
    },500);
    const dismiss = () => { if (event) { dismissed.add(event.id); event=null; } };
    const keydown = (key:KeyboardEvent) => { if (key.key==='Escape') dismiss(); };
    window.addEventListener('keydown',keydown);
    dismissAlert = dismiss;
    return () => { disposed=true;clearInterval(poll);clearInterval(expiry);unsubscribe?.();removeAuth();window.removeEventListener('keydown',keydown); };
  });
  let dismissAlert = $state(() => {});
</script>

{#if event}
  <section class="door-alert" aria-label="Someone is at the door">
    <header><div><h1>{event.kind==='ring'?'Someone rang the doorbell.':'Someone is at the door.'}</h1><p>Eufy door camera · live view may take a few seconds</p></div><button onclick={dismissAlert}>Back to dashboard</button></header>
    {#key event.id}<DoorVideo eventId={event.id}/>{/key}
    <footer>Live view closes automatically. Dismissing it hides the view on this display.</footer>
  </section>
{/if}

<style>
  .door-alert { position:fixed; inset:0; z-index:100; background:#102d3b; color:#f5fafb; display:flex; flex-direction:column; justify-content:center; padding:clamp(12px,3vw,48px); overflow:auto; }
  header { display:flex; align-items:center; justify-content:space-between; gap:24px; margin-bottom:20px; }
  h1 { margin:0; font-size:clamp(24px,3vw,48px); font-weight:600; letter-spacing:-.025em; }
  header p, footer { margin:8px 0 0; color:#d6e3e8; font-size:clamp(13px,1.3vw,20px); line-height:1.5; }
  button { flex:none; min-height:48px; }
  footer { margin-top:16px; }
  @media(max-width:600px) { header { align-items:start; flex-direction:column; gap:12px; } }
</style>
