<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import PhotoDialog from './PhotoDialog.svelte';
  import PhotoUpload from './PhotoUpload.svelte';
  import { editorPB, photoThumbnail, type RecordModel } from './pb';
  import { addSlidePhotos, type PhotoCrop } from './layout';
  import { photoStyle } from './photo-crop';

  let { photos, urls, selected = $bindable(), crops, fit, aspect, refresh, oncrop, onapply, onclose,
    otherPhotos, startSelected = false, initialAlbum = '' }: {
    photos: RecordModel[]; urls: Record<string, string>; selected: string[]; crops: Record<string, PhotoCrop>;
    fit?: string; aspect: number; refresh: () => Promise<void>; oncrop: (id: string) => void;
    otherPhotos: string[]; onapply: () => void; onclose: () => void; startSelected?: boolean; initialAlbum?: string;
  } = $props();

  let albums = $state<RecordModel[]>([]);
  let album = $state(untrack(() => initialAlbum));
  let search = $state('');
  let onlySelected = $state(untrack(() => startSelected));
  let busy = $state(false);
  let notice = $state('');
  let limitNotice = $state('');
  let gallery: HTMLDivElement;
  const byId = $derived(new Map(photos.map(photo => [photo.id, photo])));
  const selection = $derived(new Set(selected));
  const query = $derived(search.toLocaleLowerCase().trim());
  const filtered = $derived(Boolean(query || album));
  const results = $derived(onlySelected ? [...selection] : photos
    .filter(photo => (!album || photo.album === album) && (!query || caption(photo.id).toLocaleLowerCase().includes(query)))
    .map(photo => photo.id));
  const allSelected = $derived(results.every(id => selection.has(id)));

  onMount(() => {
    editorPB.collection('albums').getFullList({ requestKey: null })
      .then(records => {
        albums = records;
        if (!albums.some(item => item.id === album)) album = '';
      })
      .catch(() => {
        album = '';
        notice = 'Couldn’t load albums. You can still choose photos from the library.';
      });
  });

  function caption(id: string) {
    const photo = byId.get(id);
    return photo ? photo.caption || 'Untitled photo' : 'Missing photo';
  }

  function changeView(selectedOnly: boolean) {
    onlySelected = selectedOnly;
    gallery.scrollTop = 0;
  }

  function update(ids: string[], add: boolean) {
    limitNotice = '';
    if (add) {
      const next = addSlidePhotos(selected, ids, otherPhotos);
      if (next.skipped) limitNotice = `Skipped ${next.skipped}. This surface can show up to 200 different photos across all slideshows.`;
      selected = next.ids;
    } else {
      const remove = new Set(ids);
      selected = selected.filter(id => !remove.has(id));
    }
  }

  async function uploaded(ids: string[]) {
    if (!ids.length) return;
    await refresh();
    update(ids, true);
    changeView(true);
    await tick();
    gallery.scrollTop = gallery.scrollHeight;
  }
</script>

<PhotoDialog title="Choose photos" applyLabel="Apply selection" {onapply} {onclose} {busy}>
  {#snippet tools()}
    <PhotoUpload compact album={onlySelected ? '' : album} bind:busy onuploaded={uploaded}
      onnotice={message => notice = message}/>
  {/snippet}

  <div class="browser">
    <div class="bar">
      <div class="views">
        <button type="button" aria-pressed={!onlySelected} onclick={() => changeView(false)}>Library</button>
        <button type="button" aria-pressed={onlySelected} onclick={() => changeView(true)}>Selected ({selected.length})</button>
      </div>
      {#if results.length}
        <button type="button" class="quiet bulk" onclick={() => update(results, !allSelected)}>
          {#if allSelected}{filtered && !onlySelected ? 'Clear shown' : 'Clear selection'}
          {:else}{filtered ? 'Select shown' : 'Select all'}{/if}
        </button>
      {/if}
    </div>

    {#if !onlySelected && photos.length}
      <div class="filters">
        <label>
          <Icon name="search" size={17}/>
          <input type="search" aria-label="Search photos" placeholder="Search photos" bind:value={search}
            oninput={() => gallery.scrollTop = 0}/>
        </label>
        {#if albums.length}
          <select aria-label="Filter by album" bind:value={album} onchange={() => gallery.scrollTop = 0}>
            <option value="">All albums</option>
            {#each albums as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
          </select>
        {/if}
      </div>
    {/if}

    {#if notice || limitNotice}
      <p role="status" class="feedback">{notice} {limitNotice}</p>
    {/if}

    <div bind:this={gallery} class="gallery" class:review={onlySelected} style:--aspect={aspect}>
      {#each results as id (id)}
        {@const chosen = selection.has(id)}
        {@const name = caption(id)}
        <div class="tile">
          <button type="button" class="photo" aria-label={name} title={name} aria-pressed={chosen}
            onclick={() => update([id], !chosen)}>
            <span class="image">
              {#if urls[id]}
                <img src={photoThumbnail(urls[id])} alt="" loading="lazy" decoding="async"
                  style={onlySelected || (chosen && crops[id]) ? photoStyle(crops[id], fit) : undefined}/>
              {:else}
                <Icon name="photos" size={30}/>
              {/if}
            </span>
            <span class="mark">{#if chosen}<Icon name="check" size={17}/>{/if}</span>
          </button>
          <div class="caption">
            <span title={name}>{name}</span>
            {#if chosen && urls[id]}
              <button type="button" aria-label={'Crop ' + name} class="quiet crop" onclick={() => oncrop(id)}>
                <Icon name="crop" size={15}/>{crops[id] ? 'Edit crop' : 'Crop'}
              </button>
            {/if}
          </div>
        </div>
      {:else}
        <div class="empty">
          <Icon name="photos" size={28}/>
          {#if onlySelected}
            <strong>No photos selected</strong>
            <button type="button" onclick={() => changeView(false)}>Browse library</button>
          {:else if photos.length}
            <strong>No matching photos</strong>
            <button type="button" onclick={() => { search = ''; album = ''; }}>Clear filters</button>
          {:else}
            <strong>Upload photos to start your slideshow</strong>
            <span>JPEG, PNG or WebP up to 20 MB each.</span>
          {/if}
        </div>
      {/each}
    </div>
  </div>
  {#snippet footer()}
    <span aria-live="polite">{selected.length} selected</span>
  {/snippet}
</PhotoDialog>

<style>
  .browser { min-height: 0; display: flex; flex-direction: column; padding-inline: var(--pad); }
  .bar, .views, .filters, .caption { display: flex; align-items: center; gap: 12px; }
  .bar, .caption { justify-content: space-between; }
  .bar { border-bottom: 1px solid var(--line); flex-wrap: wrap; gap: 0; }
  .views { gap: 20px; }
  .views button, .bulk, .crop { min-height: 44px; padding: 0; border: none; font-weight: 600; color: #066f75; }
  .views button { border-bottom: 2px solid transparent; border-radius: 0; color: var(--muted); background: transparent; }
  .views button[aria-pressed=true], .views button:hover { color: #066f75; border-bottom-color: var(--accent); }
  .filters { padding-top: 16px; }
  label { position: relative; display: flex; align-items: center; color: var(--muted); min-width: 0; flex: 1; }
  label :global(svg) { position: absolute; left: 12px; pointer-events: none; }
  input { width: 100%; min-width: 0; padding-left: 38px; }
  input, select { min-height: 44px; }
  select { min-width: 0; width: 36%; max-width: 260px; }
  .feedback { font-size: 13px; margin: 10px 0 0; overflow: auto; max-height: 5em; overflow-wrap: anywhere; }
  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
    align-content: start;
    gap: 8px 16px;
    padding: 16px var(--pad);
    margin-inline: calc(-1 * var(--pad));
    min-height: min(280px, 35vh);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .tile { min-width: 0; }
  .photo { position: relative; display: block; padding: 0; width: 100%; border: 0; }
  .image {
    display: grid; place-items: center; overflow: hidden; border-radius: 8px;
    aspect-ratio: 4/3; background: var(--workspace); color: var(--muted);
  }
  .review .image { aspect-ratio: var(--aspect); min-height: 60px; max-height: 50dvh; }
  img { display: block; width: 100%; height: 100%; min-height: 0; min-width: 0; object-fit: cover; }
  .photo[aria-pressed=true]::after, .photo:hover::after {
    content: ''; position: absolute; inset: 0; border: 3px solid var(--accent); border-radius: inherit;
  }
  .photo[aria-pressed=false]:hover::after { border-width: 1px; }
  .mark {
    position: absolute; right: 8px; top: 8px; display: grid; place-items: center;
    width: 25px; height: 25px; background: rgb(16 45 59 / 32%); border: 2px solid white;
    color: white; border-radius: 50%; box-shadow: 0 1px 3px rgb(16 45 59 / 35%);
  }
  [aria-pressed=true] .mark { background: var(--accent); }
  .caption { min-height: 44px; gap: 6px; }
  .caption span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; font-size: 12px; }
  .crop { gap: 5px; font-size: 12px; white-space: nowrap; }
  .empty { display: grid; grid-column: 1/-1; place-items: center; align-content: center; text-align: center; gap: 12px; min-height: 220px; font-size: 14px; color: var(--muted); }
  @media (max-width: 600px) {
    .gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 12px; min-height: 0; height: 60dvh; }
    .views, .filters { gap: 10px; }
    .views button, .bulk { font-size: 12px; }
    input, select { font-size: 16px; }
    input { padding-left: 32px; padding-right: 4px; }
    label :global(svg) { left: 9px; }
    select { padding-inline: 6px; }
  }
  @media (max-height: 580px) {
    .browser { overflow-y: auto; }
    .gallery { overflow: visible; min-height: 0; height: auto; }
  }
</style>
