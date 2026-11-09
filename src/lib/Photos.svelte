<script lang="ts">
  import { onMount } from 'svelte';
  import { preparePhoto } from './prepare-photo';
  import Icon from './Icon.svelte';
  import { editorPB as pb, photoUrls, errorMessage, type RecordModel } from './pb';
  let { onchanged, album = $bindable('') }: { onchanged: () => Promise<void>; album?:string } = $props();
  let photos = $state<RecordModel[]>([]); let albums = $state<RecordModel[]>([]);
  let urls = $state<Record<string,string>>({});
  let busy = $state(false); let notice = $state(''); let albumTitle = $state('');
  async function load() {
    [photos,albums] = await Promise.all([pb.collection('photos').getFullList(),pb.collection('albums').getFullList()]);
    urls=await photoUrls(pb,photos,'480x270');
    if(album&&!albums.some(record=>record.id===album))album='';
  }
  onMount(()=>{void load().catch(e=>notice=errorMessage(e));});
  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files=Array.from(input.files || []); if (!files.length) return;
    busy=true;notice='';let count=0; const failures:string[]=[];
    for (const file of files) {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {failures.push(`${file.name}: export as JPEG, PNG or WebP first.`);continue;}
      if(file.size>20*1024*1024){failures.push(`${file.name}: maximum size is 20 MB.`);continue;}
      try {
        const household=await pb.send('/api/frame/household',{});
        const body=new FormData();body.set('owner',household.owner);body.set('image',await preparePhoto(file));body.set('caption',file.name.slice(0,300));if(album)body.set('album',album);
        await pb.collection('photos').create(body);count++;
        notice=`Uploaded ${count} of ${files.length}…`;
      } catch(e){failures.push(`${file.name}: ${errorMessage(e)}`);}
    }
    try {await load();await onchanged();} catch(e){failures.push(errorMessage(e));}
    busy=false;input.value='';notice=`${count} photo${count===1?'':'s'} uploaded.${failures.length?' '+failures.join(' '):''}`;
  }
  async function createAlbum(event:SubmitEvent){
    event.preventDefault();if(!albumTitle.trim())return;busy=true;
    try{const household=await pb.send('/api/frame/household',{});const record=await pb.collection('albums').create({owner:household.owner,title:albumTitle.trim()});albumTitle='';await load();album=record.id;}
    catch(e){notice=errorMessage(e);}finally{busy=false;}
  }
  async function remove(photo:RecordModel){
    if(!confirm('Delete this photo? This cannot be undone.'))return;busy=true;
    try{await pb.collection('photos').delete(photo.id);await load();await onchanged();notice='Photo deleted.';}
    catch(e){notice=errorMessage(e);}finally{busy=false;}
  }
</script>
<section class="photo-library">
  <header><div><h2>Your photo library</h2><p>Photos are shared across surfaces.</p></div><label class="upload-button"><Icon name="publish" size={17} />{busy?'Uploading…':'Upload photos'}<input aria-label="Upload photos" type="file" accept="image/jpeg,image/png,image/webp" multiple onchange={upload} disabled={busy} /></label></header>
  <div class="album-bar"><label>Album<select aria-label="Album" bind:value={album}><option value="">All photos / no album for uploads</option>{#each albums as item}<option value={item.id}>{item.title}</option>{/each}</select></label><form onsubmit={createAlbum}><label class="sr-only" for="new-album">New album name</label><input id="new-album" placeholder="New album name" maxlength="100" bind:value={albumTitle} /><button disabled={busy||!albumTitle.trim()}>Create album</button></form></div>
  <p class="hint">JPEG, PNG or WebP · up to 20 MB each. Saved as optimized JPEGs up to 2048 px; location metadata is removed. Keep your originals elsewhere. Export HEIC photos as JPEG first.</p>
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  <div class="photo-grid">
    {#each photos.filter(photo=>!album||photo.album===album) as photo (photo.id)}
      <article><img src={urls[photo.id]} alt={photo.caption||'Uploaded photo'} loading="lazy" /><div><span title={photo.caption}>{photo.caption||'Untitled photo'}</span><button class="quiet" onclick={()=>remove(photo)} disabled={busy} aria-label={`Delete ${photo.caption||'photo'}`}>Delete</button></div></article>
    {:else}<div class="library-empty"><span class="empty-photo-icon"><Icon name="photos" size={32} /></span><h3>A little more you.</h3><p>Upload your first photos, then add them to a slideshow in the layout editor.</p></div>{/each}
  </div>
</section>
<style>
  .photo-library { max-width:1200px; padding:40px 36px; margin:auto; }
  header { display:flex; align-items:center; justify-content:space-between; gap:20px; padding-bottom:28px; border-bottom:1px solid var(--line); }
  h2 { font-size:30px; font-weight:650; letter-spacing:-.035em; margin:0 0 10px; }
  p { color:var(--muted); line-height:1.6; margin:0; }
  .upload-button { display:inline-flex; align-items:center; gap:8px; position:relative; overflow:hidden; background:var(--accent); color:#fff; border-radius:8px; padding:12px 18px; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap; }
  .upload-button:hover { background:#066d70; }
  .upload-button:focus-within { outline:3px solid #eab44d; outline-offset:3px; }
  .upload-button input { position:absolute; inset:0; opacity:0; cursor:pointer; width:100%; }
  .album-bar { display:flex; flex-wrap:wrap; align-items:end; justify-content:space-between; gap:18px; margin:24px 0 12px; }
  .album-bar label { display:grid; gap:8px; font-size:13px; }
  form { display:flex; gap:8px; }
  .hint { font-size:12px; margin-bottom:24px; }
  .photo-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:20px; }
  article { min-width:0; background:#fff; border:1px solid var(--line); border-radius:12px; overflow:hidden; }
  img { width:100%; aspect-ratio:16/10; object-fit:cover; display:block; background:var(--workspace); }
  article > div { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; }
  article span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12px; }
  .library-empty { grid-column:1/-1; min-height:320px; display:grid; align-content:center; justify-items:center; text-align:center; border:1px solid var(--line); background:var(--panel); border-radius:12px; padding:32px; }
  .empty-photo-icon { display:grid; place-items:center; width:72px; height:72px; background:var(--accent-soft); color:var(--accent); border-radius:18px; margin-bottom:24px; }
  .library-empty p { max-width:42ch; font-size:13px; line-height:1.8; }
  h3 { font-size:24px; font-weight:550; letter-spacing:-.025em; margin:0 0 10px; }
  @media(max-width:600px){.photo-library{padding:20px;}header{align-items:start;flex-direction:column;}form{width:100%;}form input{min-width:0;width:100%;}.photo-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}article>div{flex-wrap:wrap;}h2{font-size:24px;}}
</style>
