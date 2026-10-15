import { gsap } from 'gsap';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
gsap.registerPlugin(MotionPathPlugin);
const web = `<svg viewBox="0 0 330 280" fill="none" xmlns="http://www.w3.org/2000/svg"><g stroke="currentColor" stroke-width=".8"><path d="M0 0L325 29M0 0L306 110M0 0L260 189M0 0L177 246M0 0L69 279M0 0L8 260"/><path d="M38 3Q32 9 36 13Q28 16 31 23Q19 23 21 30Q8 27 9 37Q4 29 1 32M78 7Q68 18 74 27Q57 31 62 45Q42 48 43 60Q21 59 17 73Q8 60 2 65M126 11Q111 30 120 43Q91 51 101 73Q70 78 70 97Q34 95 28 116Q13 97 3 104M176 16Q152 40 166 60Q131 70 143 104Q96 106 96 134Q47 132 38 157Q18 138 5 147M231 21Q202 55 218 78Q172 94 189 137Q128 143 127 177Q61 175 50 204Q26 176 6 192M287 26Q252 68 271 97Q211 117 233 170Q159 177 159 222Q77 217 62 252Q32 220 7 239"/><path opacity=".55" d="M33 10L55 3M148 52L187 4M68 140L29 181M183 90L255 81M109 182L145 240M24 87L3 122"/></g></svg>`;

export interface EffectOptions { holiday?: string; level: 'off' | 'subtle' | 'standard'; motion?: boolean; bats?: boolean; spider?: boolean; snow?: boolean; webs?: boolean }
export function mountEffects(root: HTMLElement, options: EffectOptions) {
  const actors = root.querySelector<HTMLElement>('.seasonal-actors')!;
  const canvas = root.querySelector('canvas')!;
  const ctx = canvas.getContext('2d', { alpha: true });
  const webs = root.querySelector<HTMLElement>('.seasonal-webs')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const random = (min: number,max: number) => min + Math.random()*(max-min);
  const subtle = () => options.level === 'subtle';
  const state = {timeline:null as gsap.core.Timeline | null, raf:0, timer:0, busy:false, disposed:false};
  const active = () => !state.disposed && options.motion !== false && !document.hidden && !reduced.matches && options.level !== 'off';
  const permitted = (kind: 'bats' | 'spider' | 'snow') => active() && options[kind] !== false && options.holiday === (kind === 'snow' ? 'christmas' : 'halloween');
  webs.innerHTML = options.holiday === 'halloween' && options.level !== 'off' && options.webs !== false ? web + web : '';
  function clear() {
    clearTimeout(state.timer); cancelAnimationFrame(state.raf); state.timeline?.kill();
    state.timer=0; state.raf=0; state.timeline=null; state.busy=false;
    actors.replaceChildren(); ctx?.clearRect(0,0,1920,1080);
  }
  function schedule(delay=options.holiday === 'halloween' && options.bats !== false ? random(20000,35000) : random(55000,95000)) {
    clearTimeout(state.timer);
    if (!active() || state.busy) return;
    // Favor grouped bat passes 3:1 over the spider without overlapping actors.
    const choices = (['bats','bats','bats','spider','snow'] as const).filter(permitted);
    if (!choices.length) return;
    state.timer=setTimeout(()=>{
      if (!active()) return;
      state.busy=true;
      const kind=choices[Math.floor(Math.random()*choices.length)];
      if(kind==='bats')flyBats();else if(kind==='spider')lowerSpider();else snow();
    },delay);
  }
  function finish(){state.timeline=null;state.busy=false;actors.replaceChildren();ctx?.clearRect(0,0,1920,1080);schedule();}
  function flyBats() {
    const timeline = gsap.timeline({ onComplete: finish });
    state.timeline = timeline;
    const count = subtle() ? 12 : 30;
    const reverse = Math.random() < .45;
    const direction = reverse ? -1 : 1;
    // Shared sweeping corridor, not independent random wandering. Foreground followers
    // arrive later and cross faster; scale is depth, not a giant screen-covering icon.
    for (let i = 0; i < count; i++) {
      const near = i >= count - 3;
      const size = near ? random(115, 170) : random(42, 100);
      const bat = document.createElement('div');
      bat.className = 'bat';
      bat.style.width = size + 'px'; bat.style.height = size * 218 / 600 + 'px';
      bat.style.opacity = near ? '.98' : String(random(.65, .92));
      bat.style.setProperty('--beat', random(.19, .3) + 's');
      bat.style.setProperty('--phase', -random(0, .3) + 's');
      bat.innerHTML = '<div class="bat-art"><img class="wing-left" src="/seasonal/bat.png" alt=""><img class="body" src="/seasonal/bat.png" alt=""><img class="wing-right" src="/seasonal/bat.png" alt=""></div>';
      actors.append(bat);
      const offset = random(-135, 135);
      const x = reverse ? 2120 : -200;
      gsap.set(bat, { x, y: 820 + offset, rotation: direction * -15, scale: .65 });
      // A denser flock, not a longer continuous stream: cap the entrance window.
      const at = i * (subtle() ? .105 : .065) + random(0, .14);
      const duration = near ? random(3, 3.6) : random(3.8, 4.8);
      const point = (x: number, y: number) => ({ x: reverse ? 1920 - x : x, y });
      timeline.set(bat, { visibility: 'visible' }, at);
      timeline.to(bat, {
        motionPath: { path: [point(230, 540 + offset), point(750, 275 + offset), point(1270, 350 + offset * .7), point(1650, 210 + offset), point(2140, 45 + offset)], curviness: 1.1 },
        scale: near ? 1.35 : 1,
        duration, ease: 'none',
        onComplete: () => bat.remove(),
      }, at);
      timeline.to(bat, { rotation: direction * 13, duration: duration * .45, ease: 'sine.inOut' }, at);
      timeline.to(bat, { rotation: direction * -22, duration: duration * .55, ease: 'sine.inOut' }, at + duration * .45);
    }
  }
  function lowerSpider() {
    const rig = document.createElement('div'); rig.className = 'spider-rig';
    // Original silhouette, not the smiling character styling in the CSS references.
    rig.innerHTML = `<div class="thread"></div><svg class="spider-art" viewBox="0 0 72 74"><g class="spider-legs" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M31 34L21 24 11 8M30 37L15 30 3 23M29 41L13 43 2 57M31 45L22 53 19 70M41 34L51 24 61 8M42 37L57 30 69 23M43 41L59 43 70 57M41 45L50 53 53 70"/></g><ellipse cx="36" cy="45" rx="7" ry="11" fill="currentColor"/><ellipse cx="36" cy="32" rx="4.5" ry="6" fill="currentColor"/><path d="M34 28L32 23M38 28L40 23" stroke="currentColor" stroke-width="1.4"/></svg>`;
    actors.append(rig);
    const x = Math.random() < .5 ? 26 : 1825;
    gsap.set(rig, { x, y: -780 });
    const tl = gsap.timeline({ onComplete: finish }); state.timeline = tl;
    tl.to(rig, { y: subtle() ? -550 : -405, duration: 3.6, ease: 'power1.inOut' })
      .to(rig, { rotation: 1.3, duration: .7, ease: 'sine.inOut' })
      .to(rig, { rotation: -.9, duration: 1.2, ease: 'sine.inOut' })
      .to(rig, { rotation: 0, duration: .8, ease: 'sine.inOut' })
      .to(rig, { y: -780, duration: 3.3, ease: 'power1.inOut' }, '+=.7');
  }
  function snow() {
    if (!ctx) { finish(); return; }
    const flakes = Array.from({ length: subtle() ? 45 : 90 }, () => ({
      x: random(-60, 1920), y: random(-1080, 0), r: random(1.3, 4.1),
      speed: random(45, 120), phase: random(0, Math.PI * 2), opacity: random(.35, .85),
    }));
    let start = 0, last = 0;
    const render = (now: number) => {
      if (!start) { start = now; last = now; }
      const elapsed = (now - start) / 1000;
      const dt = Math.min((now - last) / 1000, .05); last = now;
      ctx.clearRect(0, 0, 1920, 1080);
      if (elapsed >= 22 || !permitted('snow')) return finish();
      const envelope = Math.min(1, elapsed / 2, (22 - elapsed) / 3);
      for (const f of flakes) {
        f.y += f.speed * dt; f.x += (15 + Math.sin(elapsed * .6 + f.phase) * 19) * dt;
        if (f.y > 1090) { f.y = -15; f.x = random(-30, 1920); }
        if (f.x > 1930) f.x = -15;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,250,238,${f.opacity * envelope})`; ctx.fill();
      }
      state.raf = requestAnimationFrame(render);
    };
    state.raf = requestAnimationFrame(render);
  }

  function resume(){clear();schedule();}
  document.addEventListener('visibilitychange',resume);
  reduced.addEventListener('change',resume);
  schedule(1500);
  return () => {
    state.disposed=true; clear(); webs.replaceChildren();
    document.removeEventListener('visibilitychange',resume);reduced.removeEventListener('change',resume);
  };
}
