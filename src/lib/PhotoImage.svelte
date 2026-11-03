<script lang="ts">
  import {onMount} from 'svelte';
  import {PhotoLoader} from './photo-loader';
  let {src,alt='',fit='cover',backdrop=false}:{src?:string;alt?:string;fit?:string;backdrop?:boolean}=$props();
  let visible=$state('');
  const loader=new PhotoLoader(url=>visible=url);
  $effect(()=>loader.show(src));
  onMount(()=>{
    const resume=()=>{if(!document.hidden)loader.retry();};
    window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
    return()=>{loader.dispose();window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
  });
</script>

{#if visible}<img class:backdrop src={visible} {alt} style:object-fit={fit}/>{/if}

<style>
  .backdrop { position:absolute;inset:0;width:100%;height:100%;display:block; }
</style>
