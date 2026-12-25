<script lang="ts">
  import {onMount} from 'svelte';
  import type {PhotoCrop} from './layout';
  import {photoStyle} from './photo-crop';
  import {PhotoLoader} from './photo-loader';
  let {src,photoId,photoIds,crops,alt='',fit='cover',backdrop=false}:{
    src?:string; photoId?:string; photoIds:readonly string[]; crops?:Record<string,PhotoCrop>;
    alt?:string; fit?:string; backdrop?:boolean;
  }=$props();
  let visible=$state.raw<{url:string;photoId?:string}>({url:''});
  let retained=$state.raw<{photoId:string;crop?:PhotoCrop}>();
  const loader=new PhotoLoader((url,photoId)=>visible={url,photoId});
  const selectedId=$derived(visible.photoId && photoIds.includes(visible.photoId) ? visible.photoId : undefined);
  const selectedCrop=$derived(selectedId ? crops?.[selectedId] : undefined);
  const crop=$derived(selectedId ? selectedCrop : retained?.photoId===visible.photoId ? retained?.crop : undefined);
  $effect(()=>{
    // A removed photo can stay on screen while the replacement downloads.
    if(selectedId)retained={photoId:selectedId,crop:selectedCrop};
    else if(!visible.photoId)retained=undefined;
  });
  $effect(()=>loader.show(src,photoId));
  onMount(()=>{
    const resume=()=>{if(!document.hidden)loader.retry();};
    window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
    return()=>{loader.dispose();window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
  });
</script>

{#if visible.url}
  <div class="photo-viewport" class:backdrop-viewport={backdrop}>
    <img class:backdrop src={visible.url} {alt} style={photoStyle(crop,fit)}/>
  </div>
{/if}

<style>
  .photo-viewport { position:relative;width:100%;height:100%;overflow:hidden;isolation:isolate; }
  .backdrop-viewport { position:absolute;inset:0; }
  img { width:100%;height:100%;display:block; }
</style>
