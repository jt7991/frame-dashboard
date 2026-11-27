import { gsap } from 'gsap';
import { prepareBatAtlas, startBatFlock } from './bat-canvas';
import { cornerWeb as web } from './corner-web';
import { startChristmasSnow } from './christmas-snow';
import { prepareTurkeyAtlas, startThanksgivingEffect } from './thanksgiving-canvas';

export interface EffectOptions { holiday?: string; level: 'off' | 'subtle' | 'standard'; motion?: boolean; bats?: boolean; spider?: boolean; snow?: boolean; santa?: boolean; webs?: boolean; leaves?: boolean; turkey?: boolean }
const movingEffects = ['bats', 'bats', 'bats', 'spider', 'santa', 'snow', 'leaves', 'turkey'] as const;
type MovingEffect = typeof movingEffects[number];

export function mountEffects(root: HTMLElement, options: EffectOptions) {
  const actors = root.querySelector<HTMLElement>('.seasonal-actors')!;
  const canvas = root.querySelector('canvas')!;
  const ctx = canvas.getContext('2d', { alpha: true });
  const webs = root.querySelector<HTMLElement>('.seasonal-webs')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const random = (min: number,max: number) => min + Math.random()*(max-min);
  const subtle = () => options.level === 'subtle';
  const state = {timeline:null as gsap.core.Timeline | null, cancelCanvas:undefined as (()=>void)|undefined, timer:0, busy:false, disposed:false, lastVisit:undefined as MovingEffect | undefined};
  const active = () => !state.disposed && options.motion !== false && !document.hidden && !reduced.matches && options.level !== 'off';
  const permitted = (kind: MovingEffect) => active() && options[kind] !== false && options.holiday === (kind === 'snow' || kind === 'santa' ? 'christmas' : kind === 'leaves' || kind === 'turkey' ? 'thanksgiving' : 'halloween');
  webs.innerHTML = options.holiday === 'halloween' && options.level !== 'off' && options.webs !== false ? web + web : '';
  function clear() {
    clearTimeout(state.timer); state.timeline?.kill(); state.cancelCanvas?.(); state.cancelCanvas=undefined;
    state.timer=0; state.timeline=null; state.busy=false;
    actors.replaceChildren(); ctx?.clearRect(0,0,canvas.width,canvas.height);
  }
  function schedule(delay=options.holiday === 'thanksgiving' ? (subtle() ? random(45000,70000) : random(20000,35000)) : options.holiday === 'halloween' && options.bats !== false ? random(20000,35000) : random(55000,95000)) {
    clearTimeout(state.timer);
    if (!active() || state.busy) return;
    // Favor grouped bat passes 3:1 over the spider without overlapping actors.
    const choices = movingEffects.filter(permitted);
    if (!choices.length) return;
    state.timer=window.setTimeout(()=>{
      if (!active()) return;
      state.busy=true;
      // Alternate Christmas and Thanksgiving visits so both enabled effects appear.
      const kind = options.holiday === 'halloween'
        ? choices[Math.floor(Math.random() * choices.length)]
        : choices.find(choice => choice !== state.lastVisit) ?? choices[0];
      state.lastVisit = kind;
      if (kind === 'bats') flyBats();
      else if (kind === 'spider') lowerSpider();
      else if (kind === 'santa') flySanta();
      else if (kind === 'snow') state.cancelCanvas = startChristmasSnow(canvas, subtle(), () => permitted(kind), finish);
      else state.cancelCanvas = startThanksgivingEffect(canvas, kind, subtle(), () => permitted(kind), finish);
    },delay);
  }
  function finish(){
    state.timeline=null;state.cancelCanvas=undefined;state.busy=false;actors.replaceChildren();ctx?.clearRect(0,0,canvas.width,canvas.height);
    schedule(state.lastVisit === 'santa' && permitted('snow') ? random(3000, 6000) : undefined);
  }
  function flyBats() {
    state.cancelCanvas=startBatFlock(canvas,subtle(),()=>permitted('bats'),finish);
  }
  function lowerSpider() {
    const rig = document.createElement('div'); rig.className = 'spider-rig';
    // Original silhouette, not the smiling character styling in the CSS references.
    rig.innerHTML = `<div class="thread"></div><svg class="spider-art" viewBox="0 0 72 74"><g class="spider-legs" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M31 34L21 24 11 8M30 37L15 30 3 23M29 41L13 43 2 57M31 45L22 53 19 70M41 34L51 24 61 8M42 37L57 30 69 23M43 41L59 43 70 57M41 45L50 53 53 70"/></g><ellipse cx="36" cy="45" rx="7" ry="11" fill="currentColor"/><ellipse cx="36" cy="32" rx="4.5" ry="6" fill="currentColor"/><path d="M34 28L32 23M38 28L40 23" stroke="currentColor" stroke-width="1.4"/></svg>`;
    actors.append(rig);
    // Keep the spider near the middle, with modest variation between visits.
    const x = random(1920 * .35 - 36, 1920 * .65 - 36);
    gsap.set(rig, { x, y: -780 });
    const tl = gsap.timeline({ onComplete: finish }); state.timeline = tl;
    tl.to(rig, { y: subtle() ? -550 : -405, duration: 3.6, ease: 'power1.inOut' })
      .to(rig, { rotation: 1.3, duration: .7, ease: 'sine.inOut' })
      .to(rig, { rotation: -.9, duration: 1.2, ease: 'sine.inOut' })
      .to(rig, { rotation: 0, duration: .8, ease: 'sine.inOut' })
      .to(rig, { y: -780, duration: 3.3, ease: 'power1.inOut' }, '+=.7');
  }
  function flySanta() {
    const sleigh = new Image();
    sleigh.className = 'santa-sleigh';
    sleigh.alt = '';
    sleigh.width = subtle() ? 480 : 650;
    sleigh.src = '/seasonal/santa-sleigh.svg';
    const rect = actors.getBoundingClientRect();
    const aspectCorrection = rect.height > 0 ? (rect.width / 1920) / (rect.height / 1080) : 1;
    gsap.set(sleigh, { x: -sleigh.width - 30, y: 145, rotation: -6, scaleY: aspectCorrection });
    actors.append(sleigh);
    const flight = gsap.timeline({ onComplete: finish });
    state.timeline = flight;
    flight.to(sleigh, { x: 1950, duration: 10, ease: 'none' }, 0)
      .to(sleigh, { y: 45, rotation: -2, duration: 4, ease: 'sine.out' }, 0)
      .to(sleigh, { y: 58, rotation: 1, duration: 2.7, ease: 'sine.inOut' }, 4)
      .to(sleigh, { y: 24, rotation: -4, duration: 3.3, ease: 'sine.inOut' }, 6.7);
  }

  function resume(){clear();schedule();}
  document.addEventListener('visibilitychange',resume);
  reduced.addEventListener('change',resume);
  if(options.holiday==='halloween' && options.level!=='off' && options.bats!==false && options.motion!==false && !reduced.matches)void prepareBatAtlas().catch(()=>{});
  if(options.holiday==='thanksgiving' && options.level!=='off' && options.turkey!==false && options.motion!==false && !reduced.matches)void prepareTurkeyAtlas().catch(()=>{});
  schedule(1500);
  return () => {
    state.disposed=true; clear(); webs.replaceChildren();
    document.removeEventListener('visibilitychange',resume);reduced.removeEventListener('change',resume);
  };
}
