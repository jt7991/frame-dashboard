<script lang="ts">
  import Icon from './Icon.svelte';
  import { editorPB as pb, errorMessage } from './pb';
  import { preparePhoto } from './prepare-photo';

  let {
    album = '',
    busy = $bindable(),
    onuploaded,
    onnotice,
    compact = false,
  }: {
    album?: string;
    busy: boolean;
    onuploaded: (ids: string[]) => Promise<void>;
    onnotice: (message: string) => void;
    compact?: boolean;
  } = $props();

  const formats = ['image/jpeg', 'image/png', 'image/webp'];

  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (busy || !files.length) return;

    const uploadAlbum = album;
    const ids: string[] = [];
    const failures: string[] = [];
    let household: {owner: string} | undefined;
    busy = true;

    try {
      onnotice('');
      for (const file of files) {
        if (!formats.includes(file.type)) {
          failures.push(`${file.name}: export as JPEG, PNG or WebP first.`);
          continue;
        }
        if (file.size > 20 * 1024 * 1024) {
          failures.push(`${file.name}: maximum size is 20 MB.`);
          continue;
        }

        try {
          household ??= await pb.send<{owner: string}>('/api/frame/household', {});
          const body = new FormData();
          body.set('owner', household.owner);
          body.set('image', await preparePhoto(file));
          body.set('caption', file.name.slice(0, 300));
          if (uploadAlbum) body.set('album', uploadAlbum);

          const photo = await pb.collection('photos').create(body);
          ids.push(photo.id);
        } catch (error) {
          failures.push(`${file.name}: ${errorMessage(error)}`);
          continue;
        }
        onnotice(`Uploaded ${ids.length} of ${files.length}…`);
      }

      try {
        await onuploaded(ids);
      } catch (error) {
        failures.push(errorMessage(error));
      }
    } finally {
      input.value = '';
      busy = false;
    }

    const summary = `${ids.length} photo${ids.length === 1 ? '' : 's'} uploaded.`;
    onnotice([summary, ...failures].join(' '));
  }
</script>

<label class="upload-button" class:compact class:busy>
  <Icon name="publish" size={17} />
  <span>{#if busy}Uploading…{:else}Upload{#if !compact}<span> photos</span>{/if}{/if}</span>
  <input aria-label="Upload photos" type="file" accept={formats.join(',')} multiple onchange={upload} disabled={busy} />
</label>

<style>
  .upload-button { display:inline-flex; align-items:center; justify-content:center; gap:8px; position:relative; overflow:hidden; background:var(--accent); color:#fff; border-radius:8px; padding:12px 18px; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap; }
  .upload-button:hover { background:#066d70; }
  .upload-button:focus-within { outline:3px solid #eab44d; outline-offset:3px; }
  .upload-button input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:inherit; }
  .compact { min-height:44px; min-width:44px; padding:0 12px; border:1px solid var(--control-line); background:#fff; color:var(--ink); }
  .compact:hover { background:#f0f6f4; border-color:#91b3b0; }
  .compact.busy { opacity:.5; cursor:not-allowed; }
  @media (max-width:600px) {
    .upload-button { min-height:44px; padding-inline:12px; }
    .upload-button span span { display:none; }
  }
</style>
