<script lang="ts">
  import { onMount } from 'svelte';
  import type Hls from 'hls.js';
  import { displayPB as pb } from './pb';
  let { eventId }: {eventId:string} = $props();
  let video: HTMLVideoElement;
  let status = $state('Opening the door camera…');
  let playing = $state(false);
  let failed = $state(false);
  onMount(() => {
    let disposed = false;
    let player: Hls | undefined;
    let lastProgress = Date.now();
    let lastTime = -1;
    const fail = (message:string) => {
      if (disposed) return;
      playing = false; failed = true; status = message;
      player?.destroy(); player = undefined;
      video?.pause(); video?.removeAttribute('src'); video?.load();
    };
    async function start() {
      try {
        const [{default:Hls}, fileToken] = await Promise.all([import('hls.js/light'),pb.files.getToken()]);
        if (disposed) return;
        if (!Hls.isSupported()) { fail('This browser cannot play the protected live stream. Update the display browser.'); return; }
        const origin = new URL(pb.baseURL).origin;
        player = new Hls({
          liveSyncDuration:4, liveMaxLatencyDuration:8,
          maxBufferLength:8, maxMaxBufferLength:12, maxBufferSize:8388608, backBufferLength:0,
          manifestLoadPolicy:{default:{maxTimeToFirstByteMs:5000,maxLoadTimeMs:5000,timeoutRetry:{maxNumRetry:3,retryDelayMs:1000,maxRetryDelayMs:1000},errorRetry:{maxNumRetry:12,retryDelayMs:1000,maxRetryDelayMs:1000}}},
          xhrSetup(xhr,url) {
            const target = new URL(url,origin);
            if (target.origin !== origin) throw new Error('Blocked external stream request.');
            if (target.pathname.startsWith('/api/files/')) target.searchParams.set('token',fileToken);
            xhr.open('GET',target.href,true);
            if (!target.pathname.startsWith('/api/files/')) xhr.setRequestHeader('Authorization',pb.authStore.token);
          },
        });
        player.on(Hls.Events.ERROR,(_event,data) => { if (data.fatal) {video.dataset.streamError=data.details;fail('Live video is unavailable. Check the Windows bridge and try the next door event.');} });
        player.on(Hls.Events.MANIFEST_PARSED,() => { void video.play().catch(() => { status = 'Tap Play to open the live camera.'; }); });
        player.loadSource(pb.buildURL(`/api/frame/door-stream/${eventId}/playlist`));
        player.attachMedia(video);
      } catch { fail('Unable to open the live camera. Check the connection and Windows bridge.'); }
    }
    void start();
    const watchdog = setInterval(() => {
      if (failed || disposed) return;
      if (video?.paused && video.currentTime > 0 && !video.ended) {
        playing=false;status='Live view paused · press Play to resume';lastProgress=Date.now();return;
      }
      if (video && video.currentTime > lastTime && !video.paused && video.readyState >= 2) {
        lastTime = video.currentTime; lastProgress = Date.now(); playing = true; status = 'Live video · muted';
      } else if (Date.now() - lastProgress > 6000) {
        playing = false; status = 'Waiting for live video…';
        if (Date.now() - lastProgress > 20000) fail('The live stream stopped responding. Check the Windows bridge.');
      }
    },500);
    return () => { disposed = true; clearInterval(watchdog); player?.destroy(); };
  });
</script>

<div class="camera" class:failed>
  <video bind:this={video!} autoplay muted playsinline controls aria-label="Doorbell live camera, muted" onvolumechange={()=>{if(video&&!video.muted)video.muted=true;}} onwaiting={()=>{playing=false;status='Buffering live video…';}} onended={()=>{playing=false;status='The live view has ended.';}}></video>
  <p class:live={playing} role="status">{status}</p>
</div>

<style>
  .camera { position:relative; min-height:180px; background:#07171e; }
  video { display:block; width:100%; max-height:72vh; aspect-ratio:16/9; object-fit:contain; }
  .failed video { visibility:hidden; }
  p { position:absolute; top:12px; left:16px; right:16px; margin:0; padding:10px 14px; background:#102d3b; color:#f5fafb; border-radius:6px; font-size:clamp(14px,1.6vw,24px); line-height:1.5; }
  p.live { left:auto; background:#173d4d; }
</style>
