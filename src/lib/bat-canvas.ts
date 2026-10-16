// One bounded 720p canvas replaces 90 clipped, independently composited image layers.
// Wing articulation is baked once; no clipping, DOM writes or sprite allocations per frame.
const WIDTH = 1280, HEIGHT = 720, CELL_W = 256, CELL_H = 144, FRAMES = 12;
let atlasPromise: Promise<HTMLCanvasElement> | undefined;
const ease = (value: number) => (1 - Math.cos(value * Math.PI)) / 2;
export function prepareBatAtlas(): Promise<HTMLCanvasElement> {
  if (atlasPromise) return atlasPromise;
  atlasPromise = new Promise<HTMLCanvasElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const atlas = document.createElement('canvas'); atlas.width = CELL_W * FRAMES; atlas.height = CELL_H;
        const ctx = atlas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
        const scale = 220 / 600, h = 218 * scale;
        for (let frame = 0; frame < FRAMES; frame++) {
          const flap = (1 - Math.cos(frame / FRAMES * Math.PI * 2)) / 2;
          ctx.save(); ctx.translate(frame * CELL_W + CELL_W / 2, CELL_H / 2);
          for (const side of [-1, 1]) {
            const pivotX = side * 18 * scale, pivotY = -h * .13;
            ctx.save(); ctx.translate(pivotX, pivotY);
            ctx.rotate(side * (-.08 + flap * .36)); ctx.scale(1 - flap * .68, 1);
            const sx = side < 0 ? 0 : 318;
            ctx.drawImage(image, sx, 0, 282, 218, sx * scale - 110 - pivotX, -h / 2 - pivotY, 282 * scale, h);
            ctx.restore();
          }
          ctx.drawImage(image, 264, 0, 72, 218, -36 * scale, -h / 2, 72 * scale, h);
          ctx.restore();
        }
        resolve(atlas);
      } catch (error) { reject(error); }
    };
    image.onerror = () => reject(new Error('Bat image unavailable'));
    image.src = '/seasonal/bat.png';
  }).catch(error => { atlasPromise = undefined; throw error; });
  return atlasPromise;
}

// Arc-length table: a smooth shared corridor with roughly constant travel speed.
function flightPath(offset: number, reverse: boolean) {
  const points = [[-200,820+offset],[230,540+offset],[750,275+offset],[1270,350+offset*.7],[1650,210+offset],[2140,45+offset]];
  const sampled: {x:number;y:number;distance:number}[] = []; let distance = 0;
  for (let segment = 0; segment < points.length - 1; segment++) {
    const a = points[Math.max(0,segment-1)], b = points[segment], c = points[segment+1], d = points[Math.min(points.length-1,segment+2)];
    for (let step = 0; step <= 24; step++) {
      const t = step/24, t2=t*t, t3=t2*t;
      const coordinate = (axis:number) => .5*((2*b[axis])+(-a[axis]+c[axis])*t+(2*a[axis]-5*b[axis]+4*c[axis]-d[axis])*t2+(-a[axis]+3*b[axis]-3*c[axis]+d[axis])*t3);
      const x=coordinate(0), y=coordinate(1), last=sampled[sampled.length-1];
      if(last)distance+=Math.hypot(x-last.x,y-last.y);
      sampled.push({x,y,distance});
    }
  }
  const path = new Float32Array(97*2); let cursor=1;
  for(let i=0;i<=96;i++) {
    const target=distance*i/96;
    while(cursor<sampled.length-1 && sampled[cursor].distance<target)cursor++;
    const a=sampled[cursor-1],b=sampled[cursor],t=(target-a.distance)/(b.distance-a.distance || 1);
    const x=a.x+(b.x-a.x)*t;
    path[i*2]=reverse?1920-x:x;path[i*2+1]=a.y+(b.y-a.y)*t;
  }
  return path;
}

export function startBatFlock(canvas: HTMLCanvasElement, subtle: boolean, allowed: () => boolean, complete: () => void) {
  let disposed=false, raf=0;
  const ctx=canvas.getContext('2d',{alpha:true});
  function clear() {
    cancelAnimationFrame(raf);raf=0;
    ctx?.setTransform(1,0,0,1,0,0);ctx?.clearRect(0,0,canvas.width,canvas.height);
    if(ctx)ctx.globalAlpha=1;
    delete canvas.dataset.effect;delete canvas.dataset.count;
  }
  void prepareBatAtlas().then(atlas=>{
    if(disposed)return;
    if(!ctx || !allowed()){complete();return;}
    canvas.width=WIDTH;canvas.height=HEIGHT;
    const random=(min:number,max:number)=>min+Math.random()*(max-min);
    const count=subtle?12:30, reverse=Math.random()<.45, direction=reverse?-1:1;
    const bats=Array.from({length:count},(_,i)=>{
      const near=i>=count-3;
      return {size:near?random(115,170):random(42,100),alpha:near ? .98 : random(.65,.92),
        beat:random(.19,.3),phase:Math.random(),path:flightPath(random(-135,135),reverse),
        start:i*(subtle ? .105 : .065)+random(0,.14),duration:near?random(3,3.6):random(3.8,4.8),endScale:near?1.35:1};
    });
    const end=Math.max(...bats.map(b=>b.start+b.duration));
    canvas.dataset.effect='bats';canvas.dataset.count=String(count);
    let start:number|undefined,lastPaint=-Infinity;
    function render(now:number) {
      if(disposed)return;
      if(start===undefined)start=now;
      const elapsed=(now-start)/1000;
      if(!allowed() || elapsed>=end){clear();complete();return;}
      raf=requestAnimationFrame(render);
      // Time-based movement, capped at 30 paints/s; no catch-up frames after stalls.
      if(now-lastPaint<1000/30-1)return;
      lastPaint=now;
      ctx!.setTransform(1,0,0,1,0,0);ctx!.clearRect(0,0,WIDTH,HEIGHT);
      for(const bat of bats) {
        const p=(elapsed-bat.start)/bat.duration;if(p<0 || p>=1)continue;
        const sample=p*96,index=Math.floor(sample),t=sample-index;
        const x=bat.path[index*2]+(bat.path[(index+1)*2]-bat.path[index*2])*t;
        const y=bat.path[index*2+1]+(bat.path[(index+1)*2+1]-bat.path[index*2+1])*t;
        const bank=direction*(p<.45?-15+28*ease(p/.45):13-35*ease((p-.45)/.55))*Math.PI/180;
        const size=bat.size*(.65+(bat.endScale-.65)*p), s=size/220*WIDTH/1920;
        const cosine=Math.cos(bank)*s,sine=Math.sin(bank)*s;
        ctx!.setTransform(cosine,sine,-sine,cosine,x*WIDTH/1920,y*HEIGHT/1080);
        ctx!.globalAlpha=bat.alpha;
        const frame=Math.floor(((elapsed/bat.beat+bat.phase)%1)*FRAMES);
        ctx!.drawImage(atlas,frame*CELL_W,0,CELL_W,CELL_H,-CELL_W/2,-CELL_H/2,CELL_W,CELL_H);
      }
    }
    raf=requestAnimationFrame(render);
  }).catch(()=>{if(!disposed){clear();complete();}});
  return ()=>{disposed=true;clear();};
}
