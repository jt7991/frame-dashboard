<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import PhotoSelection from './PhotoSelection.svelte';
  import PhotoUpload from './PhotoUpload.svelte';
  import { boardsOf, type Layout, type Widget } from './layout';
  import { editorPB as pb, photoThumbnail, errorMessage, type RecordModel } from './pb';
  let { layout = $bindable(), boardId, widgetId, photos, urls, onchanged, album = $bindable('') }: {
    layout: Layout; boardId?: string; widgetId: string;
    photos: RecordModel[]; urls: Record<string,string>; onchanged: () => Promise<void>; album?: string;
  } = $props();
  let albums = $state<RecordModel[]>([]);
  let destination = $state('');
  const boards = $derived(boardsOf(layout));
  const shows = $derived.by(() => {
    const items = boards.flatMap(board => {
      if (board.face) return [];
      const widgets = board.widgets.filter(widget => widget.type === 'photos');
      return widgets.map((widget, i) => ({
        id: board.id + '/' + widget.id, boardId: board.id, widgetId: widget.id,
        name: board.name + ' · ' + (widget.settings.title || 'Slideshow') + (widgets.length > 1 ? ' (' + (i+1) + ')' : ''),
        settings: widget.settings, widget: widget as Widget | undefined
      }));
    });
    if (layout.preferences && (layout.preferences.photos.photoIds?.length || boards.some(board => board.face))) {
      items.push({id: 'shared', name: 'Shared background', settings: layout.preferences.photos,
        boardId: 'shared', widgetId: '', widget: undefined});
    }
    return items;
  });
  const activeId = $derived(boards.find(board => board.id === boardId)?.face ? 'shared' : boardId);
  const show = $derived(shows.find(item => item.id === destination)
    ?? shows.find(item => item.boardId === activeId && item.widgetId === widgetId)
    ?? shows.find(item => item.boardId === activeId) ?? shows[0]);
  let busy = $state(false); let notice = $state(''); let albumTitle = $state('');
  async function load() {
    albums=await pb.collection('albums').getFullList();
    if(album&&!albums.some(record=>record.id===album))album='';
  }
  onMount(()=>{void load().catch(e=>notice=errorMessage(e));});
  async function createAlbum(event:SubmitEvent){
    event.preventDefault();if(!albumTitle.trim())return;busy=true;
    try{const household=await pb.send('/api/frame/household',{});const record=await pb.collection('albums').create({owner:household.owner,title:albumTitle.trim()});albumTitle='';await load();album=record.id;}
    catch(e){notice=errorMessage(e);}finally{busy=false;}
  }
  async function remove(photo:RecordModel){
    if(!confirm('Delete this photo? This cannot be undone.'))return;busy=true;
    try{await pb.collection('photos').delete(photo.id);await onchanged();notice='Photo deleted.';}
    catch(e){notice=errorMessage(e);}finally{busy=false;}
  }
</script>
<section class="photo-library">
  <header>
    <h2>Your photo library</h2>
    <PhotoUpload {album} bind:busy onuploaded={onchanged} onnotice={message => notice = message} />
    <p>Photos are shared across surfaces. Each slideshow keeps its own crops.</p>
  </header>
  {#if show}
    <div class="destination">
      <label>Slideshow
        <select aria-label="Slideshow" value={show.id} onchange={e => destination = e.currentTarget.value}>
          {#each shows as item (item.id)}<option value={item.id}>{item.name}</option>{/each}
        </select>
      </label>
      {#key show.id}
        <PhotoSelection bind:settings={show.settings} {layout} widget={show.widget} {photos} {urls}
          refresh={onchanged} libraryAlbum={album} disabled={busy}/>
      {/key}
    </div>
  {/if}
  <div class="album-bar">
    <label>Album
      <select aria-label="Album" bind:value={album} disabled={busy}>
        <option value="">All photos</option>
        {#each albums as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
      </select>
    </label>
    <form onsubmit={createAlbum}>
      <label class="sr-only" for="new-album">New album name</label>
      <input id="new-album" placeholder="New album name" maxlength="100" bind:value={albumTitle} />
      <button disabled={busy||!albumTitle.trim()}>Create album</button>
    </form>
  </div>
  <details class="hint">
    <summary>Upload details · JPEG, PNG or WebP up to 20 MB</summary>
    <p>Uploads go to the selected album. Choose All photos to upload without an album. We save optimized JPEGs up to 2048 px and remove location data. Keep your originals elsewhere. Export HEIC photos as JPEG first.</p>
  </details>
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  <div class="photo-grid">
    {#each photos.filter(photo=>!album||photo.album===album) as photo (photo.id)}
      <article><img src={photoThumbnail(urls[photo.id])} alt={photo.caption||'Uploaded photo'} loading="lazy" /><div><span title={photo.caption}>{photo.caption||'Untitled photo'}</span><button class="quiet" onclick={()=>remove(photo)} disabled={busy} aria-label={`Delete ${photo.caption||'photo'}`}>Delete</button></div></article>
    {:else}<div class="library-empty"><span class="empty-photo-icon"><Icon name="photos" size={32} /></span><h3>{album ? 'This album is empty' : 'No photos yet'}</h3><p>{album ? 'Upload photos here or choose All photos to see your library.' : 'Upload your first photos to start a slideshow.'}</p></div>{/each}
  </div>
</section>
<style>
  .photo-library { max-width:1200px; padding:40px 36px; margin:auto; }
  header { display:grid; grid-template-columns:1fr auto; align-items:center; gap:4px 12px; padding-bottom:20px; border-bottom:1px solid var(--line); }
  header p { grid-column:1/-1; font-size:14px; }
  h2 { font-size:28px; font-weight:650; letter-spacing:-.03em; margin:0; }
  p { color:var(--muted); line-height:1.6; margin:0; }
  .album-bar, .destination { display:flex; flex-wrap:wrap; align-items:center; gap:12px; }
  .album-bar { justify-content:space-between; margin-top:16px; }
  .destination { padding:16px 0; border-bottom:1px solid var(--line); }
  .album-bar > label, .destination label { display:grid; grid-template-columns:5rem minmax(0, 1fr); align-items:center; gap:8px; width:min(100%, 410px); font-size:13px; font-weight:600; }
  select { min-width:0; max-width:100%; min-height:44px; font-weight:400; }
  form { display:flex; gap:8px; }
  form button { white-space:nowrap; }
  .hint { margin:4px 0 12px; }
  summary { padding:8px 0; cursor:pointer; }
  .photo-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:20px; }
  article { min-width:0; background:#fff; border:1px solid var(--line); border-radius:12px; overflow:hidden; }
  img { width:100%; aspect-ratio:16/10; object-fit:cover; display:block; background:var(--workspace); }
  article > div { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; }
  article span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12px; }
  .library-empty { grid-column:1/-1; min-height:320px; display:grid; align-content:center; justify-items:center; text-align:center; border:1px solid var(--line); background:var(--panel); border-radius:12px; padding:32px; }
  .empty-photo-icon { display:grid; place-items:center; width:72px; height:72px; background:var(--accent-soft); color:var(--accent); border-radius:18px; margin-bottom:24px; }
  .library-empty p { max-width:42ch; font-size:13px; line-height:1.8; }
  h3 { font-size:24px; font-weight:550; letter-spacing:-.025em; margin:0 0 10px; }
  @media(max-width:600px){
    .photo-library{padding:16px;}
    header { padding-bottom:12px; }
    header p { font-size:12px; }
    h2 { font-size:20px; }
    .destination { padding:12px 0; gap:8px; }
    .album-bar { gap:8px; margin-top:12px; }
    form { width:100%; }
    form input { min-width:0; width:100%; }
    .photo-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
    article>div { flex-wrap:wrap; }
  }
</style>
