<script lang="ts">
  import { onMount } from 'svelte';
  import PocketBase, { BaseAuthStore } from 'pocketbase';
  import Surface from './lib/Surface.svelte';
  import { editorPB, photoUrls, errorMessage } from './lib/pb';
  import { einkFrame } from './lib/eink';
  import { layoutPhotoIds, type Layout } from './lib/layout';
  import { editorLocationURL, readEditorLocation } from './lib/editor-navigation';
  const editorURL = new URL(location.href);
  const backLocation = editorLocationURL(editorURL,{...readEditorLocation(editorURL),tab:'layout'});
  const backURL = backLocation.pathname + backLocation.search;
  const eink = einkFrame(location.search);
  let layout = $state<Layout | null>(null);
  let urls = $state<Record<string,string>>({});
  let message = $state('Opening your saved draft…');
  onMount(() => {
    let disposed = false;
    const pb = new PocketBase(editorPB.baseURL, new BaseAuthStore());
    pb.authStore.save(editorPB.authStore.token, editorPB.authStore.record);
    const owner = pb.authStore.record?.id;
    async function load() {
      try {
        if (!pb.authStore.isValid) { message='Sign in to the editor to preview your saved draft.'; return; }
        await pb.collection('users').authRefresh();
        const id = new URLSearchParams(location.search).get('surface');
        if (!id) { message='Choose a surface in the editor first.'; return; }
        const record = await pb.collection('dashboards').getOne(id);
        const nextLayout = record.draft as Layout;
        const ids = layoutPhotoIds(nextLayout);
        // Keep each filter below PocketBase's expression limit for large selections.
        const photos = [];
        for (let start = 0; start < ids.length; start += 50) {
          const filter = ids.slice(start,start+50).map(id=>pb.filter('id = {:id}',{id})).join(' || ');
          photos.push(...await pb.collection('photos').getFullList({filter}));
        }
        const nextUrls = await photoUrls(pb,photos);
        if (!disposed && editorPB.authStore.record?.id === owner) { layout=nextLayout; urls=nextUrls; }
      } catch(error) { if (!disposed) message=errorMessage(error); }
    }
    void load(); return()=>{disposed=true;};
  });
</script>
<svelte:head><title>Frame Dashboard · Saved draft preview</title><meta name="robots" content="noindex,nofollow" /></svelte:head>
{#if layout}<Surface {layout} {urls} label="Saved draft preview" mode="editor" />{:else}<main class="preview-waiting" class:eink><h1>Preview your surface.</h1><p role="status">{message}</p><a href={backURL}>Open editor</a></main>{/if}
{#if !(eink || layout?.theme.kind === 'eink')}<aside class="preview-controls" aria-label="Preview controls"><span>Saved draft · not published</span><a href={backURL}>Back to editor</a></aside>{/if}
<style>
  .preview-waiting { min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; padding:32px; text-align:center; }
  .preview-waiting.eink { background:#fff; color:#000; }
  h1 { margin:0; font-size:28px; font-weight:600; }
  .preview-controls { position:fixed; left:50%; bottom:12px; transform:translateX(-50%); display:flex; gap:14px; align-items:center; padding:9px 14px; border:1px solid #d9dce4; border-radius:8px; background:#fff; color:#535969; box-shadow:0 4px 12px #30374312; font:12px system-ui,sans-serif; white-space:nowrap; }
  a { color:#684b94; }
  @media(max-width:500px) { .preview-controls { font-size:10px; gap:10px; } }
</style>
