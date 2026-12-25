<script lang="ts">
  import Icon from './Icon.svelte';
  import PhotoCropEditor from './PhotoCropEditor.svelte';
  import PhotoPicker from './PhotoPicker.svelte';
  import { photoThumbnail, type RecordModel } from './pb';
  import WidgetView from './Widget.svelte';
  import { layoutPhotoIds, type Layout, type PhotoCrop, type Widget } from './layout';
  import { photoStyle, widgetPhotoSize } from './photo-crop';

  let { settings = $bindable(), photos, urls, refresh, layout, widget, libraryAlbum, disabled }: {
    settings: Widget['settings']; photos: RecordModel[]; urls: Record<string, string>;
    refresh: () => Promise<void>; layout: Layout; widget?: Widget;
    libraryAlbum?: string; disabled?: boolean;
  } = $props();

  let choosing = $state(false);
  let startSelected = $state(false);
  let editing = $state('');
  let ids = $derived(settings.photoIds ?? []);
  let crops = $derived(settings.photoCrops ?? {});
  let selected = $state<string[]>([]);
  let pending = $state<Record<string, PhotoCrop>>({});
  let opening = $state<DOMRectReadOnly>();
  const size = $derived(widget && widgetPhotoSize(widget, layout.theme.gap));
  const aspect = $derived(size ? (opening?.width && opening.height ? opening.width / opening.height : size.width / size.height) : 16 / 9);
  const title = $derived(widget ? 'Slideshow photos' : 'Background photos');
  const byId = $derived(new Map(photos.map(photo => [photo.id, photo])));

  function choose(review: boolean) {
    startSelected = review;
    selected = [...ids];
    pending = { ...crops };
    choosing = true;
  }

  function edit(id: string) {
    if (!choosing) pending = { ...crops };
    editing = id;
  }

  function commit(nextIds: string[]) {
    const next = Object.fromEntries(Object.entries(pending).filter(([id]) => nextIds.includes(id)));
    settings.photoIds = nextIds;
    if (Object.keys(next).length) settings.photoCrops = next;
    else delete settings.photoCrops;
  }

  function applyCrop(crop?: PhotoCrop) {
    if (crop) pending[editing] = crop;
    else delete pending[editing];
    if (!choosing) commit(ids);
  }
</script>

{#if libraryAlbum !== undefined}
  <button type="button" {disabled} onclick={() => choose(false)} aria-haspopup="dialog">
    <Icon name="crop" size={17}/> Choose &amp; crop photos
  </button>
  <span class="count">{ids.length} selected</span>
{:else}
<section aria-label={title}>
  <div class="heading">
    <strong>{title}</strong>
    <span>{ids.length} selected</span>
  </div>
  {#if ids.length}
    <div class="strip" style:--aspect={aspect} class:single={ids.length === 1}>
      {#each ids.slice(0, 3) as id, index}
        {@const name = byId.get(id)?.caption || 'Untitled photo'}
        {#if index === 2 && ids.length > 3}
          <button type="button" class="more" aria-label="View all selected photos" onclick={() => choose(true)}>
            <span>+{ids.length - 2}</span>
          </button>
        {:else if urls[id]}
          <button type="button" class="thumb" aria-label={'Crop ' + name} title={'Crop ' + name}
            onclick={() => edit(id)}>
            <img src={photoThumbnail(urls[id])} alt="" style={photoStyle(crops[id], settings.fit)}/>
            <span><Icon name="crop" size={15}/>{#if ids.length === 1} Crop{/if}</span>
          </button>
        {:else}
          <button type="button" class="more" onclick={() => choose(true)}>Missing</button>
        {/if}
      {/each}
    </div>
  {/if}
  <button type="button" class="choose" onclick={() => choose(false)} aria-haspopup="dialog">
    <Icon name="photos" size={17}/> Choose photos
  </button>
  {#if !widget}
    <p class="hint">Shared by Photo clock, Forecast and Calendar.</p>
  {/if}
  {#if settings.fit === 'contain' && settings.photoCrops}
    <p class="hint">Custom crops override Fit whole photo. Reset a crop to show the full image.</p>
  {/if}
</section>
{/if}

{#if widget && size && (choosing || editing)}
  <!-- Use the actual mat and staged photo count without downloading more images. -->
  <div class="measurement" aria-hidden="true" inert>
    <div style:width={size.width + 'px'} style:height={size.height + 'px'} style:container-type="size">
      <WidgetView widget={{...widget, settings:{...settings, photoIds:choosing ? selected : ids}}} season={layout.theme.holiday} preview>
        {#snippet photoContent()}
          <div class="photo-viewport" bind:contentRect={opening}></div>
        {/snippet}
      </WidgetView>
    </div>
  </div>
{/if}

{#if choosing}
  <PhotoPicker {startSelected} initialAlbum={libraryAlbum} {photos} {urls} {refresh} bind:selected crops={pending} {aspect} fit={settings.fit}
    otherPhotos={layoutPhotoIds(layout, settings)}
    oncrop={edit} onapply={() => commit(selected)} onclose={() => choosing = false}/>
{/if}

{#if editing}
  <PhotoCropEditor src={urls[editing]} caption={byId.get(editing)?.caption || 'Slideshow photo'}
    initial={pending[editing]} {aspect} fit={settings.fit}
    onapply={applyCrop} onclose={() => editing = ''}/>
{/if}

<style>
  .measurement { position: fixed; inset: 0 auto auto 0; width: 0; height: 0; overflow: hidden; visibility: hidden; }
  .photo-viewport { width: 100%; height: 100%; }
  section { margin: 16px 0 20px; }
  button { min-height: 44px; }
  .count { font-size: 13px; color: var(--muted); align-self: end; line-height: 44px; }
  .heading { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; flex-wrap: wrap; font-size: 13px; }
  .heading strong { font-weight: 650; }
  .heading span { color: var(--muted); font-size: 12px; }
  .strip { display: flex; gap: 6px; margin-top: 10px; }
  .thumb, .more { position: relative; flex: 1; min-width: 0; height: 70px; padding: 0; overflow: hidden; border: none; background: var(--workspace); }
  .single .thumb { height: auto; aspect-ratio: clamp(1.4, var(--aspect), 3); max-height: 174px; }
  img { width: 100%; height: 100%; display: block; }
  .thumb span { position: absolute; bottom: 4px; right: 4px; display: flex; align-items: center; gap: 5px; padding: 5px; background: rgb(16 45 59 / 85%); color: white; border-radius: 5px; font-size: 12px; }
  .single span { padding-inline: 8px; }
  .thumb:hover span { background: var(--ink); }
  .more, .choose { color: #066f75; font-weight: 600; }
  .choose { margin-top: 10px; width: 100%; }
  .hint { margin: 8px 0 0; }
</style>
