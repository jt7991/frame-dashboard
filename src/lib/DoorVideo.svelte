<script lang="ts">
  import { onMount } from 'svelte';
  import type Hls from 'hls.js';
  import type PocketBase from 'pocketbase';
  import { displayPB } from './pb';
  let { eventId, onframe, pb = displayPB }: {eventId:string; onframe?:(eventId:string)=>void; pb?:PocketBase} = $props();
  let video: HTMLVideoElement;
  let status = $state('Opening the door camera…');
  let playing = $state(false);
  let hasFrame = $state(false);
  let buffering = $state(true);
  let autoplayBlocked = $state(false);
  let failed = $state(false);
  const loading = $derived(!failed && !autoplayBlocked && (!hasFrame || buffering));
  let playVideo = () => {};
  onMount(() => {
    let disposed = false;
    let player: Hls | undefined;
    let lastProgress = Date.now();
    let lastTime = -1;
    let frameRequest: number | undefined;
    let playAttempt = 0;
    const cancelFrame = () => {
      if (frameRequest !== undefined) video.cancelVideoFrameCallback(frameRequest);
      frameRequest = undefined;
    };
    const fail = (message:string) => {
      if (disposed) return;
      playing = false; buffering = false; autoplayBlocked = false; failed = true; status = message;
      cancelFrame();
      player?.destroy(); player = undefined;
      video?.pause(); video?.removeAttribute('src'); video?.load();
    };
    const revealFrame = () => {
      if (disposed || failed || video.paused || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      if (!hasFrame) { hasFrame = true; onframe?.(eventId); }
      playing = true; buffering = false; autoplayBlocked = false; status = 'Live video · muted';
      lastProgress = Date.now();
    };
    const observeFrame = () => {
      if (disposed || failed || hasFrame || frameRequest !== undefined) return;
      if (typeof video.requestVideoFrameCallback !== 'function') { revealFrame(); return; }
      frameRequest = video.requestVideoFrameCallback(() => {
        frameRequest = undefined;
        revealFrame();
        if (!hasFrame) observeFrame();
      });
    };
    playVideo = () => {
      if (disposed || failed) return;
      const attempt = ++playAttempt;
      autoplayBlocked = false; buffering = true; status = 'Opening the door camera…';
      lastProgress = Date.now();
      video.muted = true;
      observeFrame();
      void video.play().then(() => {
        if (!disposed && attempt === playAttempt) observeFrame();
      }).catch((reason:unknown) => {
        if (disposed || failed || attempt !== playAttempt || !video.paused) return;
        const name = (reason as { name?:string } | null)?.name;
        if (name === 'NotAllowedError') {
          playing = false; buffering = false; autoplayBlocked = true; status = 'Tap Play to open the live camera.';
        } else if (name !== 'AbortError') fail('Unable to start live video. Check the connection and Windows bridge.');
      });
    };
    const listeners = {
      loadeddata: observeFrame,
      timeupdate: observeFrame,
      playing: () => {
        if (disposed || failed) return;
        autoplayBlocked = false; buffering = false; lastProgress = Date.now();
        observeFrame();
        if (hasFrame) { playing = true; status = 'Live video · muted'; }
      },
      waiting: () => {
        if (disposed || failed || autoplayBlocked) return;
        playing = false; buffering = true; status = 'Buffering live video…';
        lastTime = video.currentTime; lastProgress = Date.now();
      },
      pause: () => { if (!disposed && !failed && hasFrame && !video.ended) { playing = false; buffering = false; status = 'Live view paused · press Play to resume'; } },
      ended: () => { if (!disposed && !failed) { playing = false; buffering = false; status = 'The live view has ended.'; } },
    };
    for (const [name, listener] of Object.entries(listeners)) video.addEventListener(name, listener);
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
        player.on(Hls.Events.MANIFEST_PARSED,playVideo);
        player.loadSource(pb.buildURL(`/api/frame/door-stream/${eventId}/playlist`));
        player.attachMedia(video);
      } catch { fail('Unable to open the live camera. Check the connection and Windows bridge.'); }
    }
    void start();
    const watchdog = setInterval(() => {
      if (failed || disposed) return;
      if (autoplayBlocked || video.ended) { lastProgress=Date.now(); return; }
      if (video.paused && hasFrame) {
        playing=false;status='Live view paused · press Play to resume';lastProgress=Date.now();return;
      }
      if (video && video.currentTime > lastTime && !video.paused && video.readyState >= 3) {
        lastTime = video.currentTime; lastProgress = Date.now(); observeFrame();
        if (hasFrame) { playing = true; buffering = false; status = 'Live video · muted'; }
      } else if (Date.now() - lastProgress > 6000) {
        playing = false; buffering = true; status = 'Waiting for live video…';
        if (Date.now() - lastProgress > 20000) fail('The live stream stopped responding. Check the Windows bridge.');
      }
    },500);
    return () => {
      disposed = true; clearInterval(watchdog); cancelFrame();
      for (const [name, listener] of Object.entries(listeners)) video.removeEventListener(name, listener);
      player?.destroy();
    };
  });
</script>

<div class="camera" class:has-frame={hasFrame} class:failed aria-busy={loading}>
  <video bind:this={video!} muted playsinline disableremoteplayback controls={hasFrame && !failed} tabindex={hasFrame && !failed ? 0 : -1} aria-hidden={!hasFrame || failed} aria-label="Doorbell live camera, muted" onvolumechange={()=>{if(video&&!video.muted)video.muted=true;}}></video>
  {#if loading}<span class="loading-indicator" aria-hidden="true"></span>{/if}
  <div class="feedback" class:quiet={playing || loading}>
    <p role="status">{status}</p>
    {#if autoplayBlocked}<button onclick={()=>playVideo()}>Play doorbell video</button>{/if}
  </div>
</div>

<style>
  .camera { position:absolute; inset:0; }
  .camera.has-frame { background:#000; }
  video { display:block; width:100%; height:100%; object-fit:cover; border:0; border-radius:0; opacity:0; pointer-events:none; }
  .has-frame video { opacity:1; pointer-events:auto; }
  .failed video { visibility:hidden; }
  .feedback { position:absolute; bottom:128px; left:16px; right:16px; padding:10px 14px; background:#000e; color:#fff; border-radius:6px; font-size:clamp(14px,1.6vw,24px); line-height:1.5; }
  .camera:not(.has-frame) .feedback { top:max(12px,env(safe-area-inset-top)); bottom:auto; right:76px; max-width:360px; }
  .feedback.quiet { inset:auto; width:1px; height:1px; margin:-1px; padding:0; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; }
  p { margin:0; }
  .feedback button { pointer-events:auto; margin-top:12px; min-height:44px; background:#fff; color:#173746; }
  .loading-indicator { position:absolute; top:max(16px,env(safe-area-inset-top)); left:max(16px,env(safe-area-inset-left)); display:grid; place-items:center; width:32px; height:32px; border-radius:50%; background:#000c; }
  .loading-indicator::before { content:''; width:16px; height:16px; border:2px solid #fff6; border-top-color:#fff; border-radius:50%; animation:spin .8s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  @media(prefers-reduced-motion:reduce) { .loading-indicator::before { animation:none; } }
</style>
