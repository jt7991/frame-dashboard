// Deterministic asset conversion. Requires FFmpeg; not used by the app or Docker build.
// Input is the unmodified GIF supplied as the owner's selected reference.
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { TURKEY_SPRITE as sheet } from '../src/lib/turkey-sprite.ts';

const input = process.argv[2];
if (!input) throw new Error('Usage: node scripts/pack-turkey-sprite.mjs path/to/original.gif');
const expectedHash = '1195ec0f684b7bc03b60f44ee840a094b03bc4c40b00e73c89651279dcc60a3a';
const inputHash = createHash('sha256').update(await readFile(input)).digest('hex');
if (inputHash !== expectedHash) throw new Error('The input is not the approved original reference GIF.');
const width = 800, height = 600, bytes = width * height * 4;
const visited = new Uint8Array(width * height), queue = new Int32Array(width * height);

function removeBackground(frame) {
  visited.fill(0);
  const background = [frame[0], frame[1], frame[2]];
  let head = 0, tail = 0;
  function visit(index) {
    if (visited[index]) return;
    visited[index] = 1;
    const p = index * 4;
    if (background.some((value, channel) => Math.abs(frame[p + channel] - value) > 5)) return;
    frame[p + 3] = 0; queue[tail++] = index;
  }
  // Only remove the neutral background connected to the image edges. White areas
  // inside the shoes and highlights retain their pixels; no per-frame auto-cropping.
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (head < tail) {
    const index = queue[head++], x = index % width, y = Math.floor(index / width);
    if (x > 0) visit(index - 1); if (x < width - 1) visit(index + 1);
    if (y > 0) visit(index - width); if (y < height - 1) visit(index + width);
  }
  // Recover the artist's antialiased edge from the pale matte, avoiding a light
  // outline against dark dashboard photos. Preserve the white sneaker surfaces.
  for (let y=1;y<height-1;y++) for (let x=1;x<width-1;x++) {
    const pos=(y*width+x)*4;
    if (!frame[pos+3] || Math.min(frame[pos],frame[pos+1],frame[pos+2])>248) continue;
    if ([pos-4,pos+4,pos-width*4,pos+width*4].every(p=>frame[p+3])) continue;
    const strength=Math.max(...background.map((value,c)=>Math.abs(frame[pos+c]-value)));
    if (strength>=225) continue;
    let interior=strength;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height)continue;
      const p=((y+dy)*width+x+dx)*4;if(!frame[p+3])continue;
      interior=Math.max(interior,...background.map((value,c)=>Math.abs(frame[p+c]-value)));
    }
    if(interior<=strength*1.2)continue;
    const alpha=strength/interior;
    for(let c=0;c<3;c++)frame[pos+c]=Math.max(0,Math.min(255,Math.round(background[c]+(frame[pos+c]-background[c])/alpha)));
    frame[pos+3]=Math.round(alpha*255);
  }
}

async function decodeFrames(onFrame) {
  const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-i', input, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { windowsHide: true });
  let error = '', count = 0, offset = 0;
  const frame = Buffer.alloc(bytes);
  ffmpeg.stderr.on('data', chunk => error += chunk.toString());
  const completion = new Promise((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', code => code === 0 ? resolve() : reject(new Error(error || `FFmpeg exited ${code}`)));
  });
  for await (const chunk of ffmpeg.stdout) {
    let pos = 0;
    while (pos < chunk.length) {
      const length = Math.min(bytes - offset, chunk.length - pos);
      chunk.copy(frame, offset, pos, pos + length); offset += length; pos += length;
      if (offset === bytes) { removeBackground(frame); onFrame(frame, count++); offset = 0; }
    }
  }
  await completion;
  if (offset || count !== sheet.frames) throw new Error(`Expected ${sheet.frames} complete frames, received ${count}.`);
}

const bounds = { left: width, top: height, right: 0, bottom: 0 };
await decodeFrames(frame => {
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!frame[(y * width + x) * 4 + 3]) continue;
    bounds.left = Math.min(bounds.left, x); bounds.right = Math.max(bounds.right, x);
    bounds.top = Math.min(bounds.top, y); bounds.bottom = Math.max(bounds.bottom, y);
  }
});
// One fixed crop across the full animation preserves the artist's head/foot motion.
const scale = (sheet.cell - 8) / Math.max(bounds.right - bounds.left + 1, bounds.bottom - bounds.top + 1);
const drawWidth = (bounds.right - bounds.left + 1) * scale;
const drawHeight = (bounds.bottom - bounds.top + 1) * scale;
const left = (sheet.cell - drawWidth) / 2, top = sheet.cell - 4 - drawHeight;
const atlas = Buffer.alloc(sheet.width * sheet.height * 4);
await decodeFrames((frame, index) => {
  const cellX = index % sheet.columns * sheet.cell, cellY = Math.floor(index / sheet.columns) * sheet.cell;
  for (let y = 0; y < sheet.cell; y++) for (let x = 0; x < sheet.cell; x++) {
    const sx = bounds.left + (x + .5 - left) / scale - .5, sy = bounds.top + (y + .5 - top) / scale - .5;
    if (sx < bounds.left || sx > bounds.right || sy < bounds.top || sy > bounds.bottom) continue;
    // Bilinear sampling in premultiplied alpha avoids a white matte at scaled edges.
    const x1 = Math.floor(sx), y1 = Math.floor(sy), tx = sx - x1, ty = sy - y1;
    const samples = [[x1,y1,(1-tx)*(1-ty)], [x1+1,y1,tx*(1-ty)], [x1,y1+1,(1-tx)*ty], [x1+1,y1+1,tx*ty]];
    let alpha = 0, r = 0, g = 0, b = 0;
    for (const [px,py,weight] of samples) {
      const pos = (py * width + px) * 4, a = frame[pos + 3] / 255 * weight;
      alpha += a; r += frame[pos] * a; g += frame[pos+1] * a; b += frame[pos+2] * a;
    }
    const dest = ((cellY + y) * sheet.width + cellX + x) * 4;
    if (alpha) { atlas[dest] = Math.round(r/alpha); atlas[dest+1] = Math.round(g/alpha); atlas[dest+2] = Math.round(b/alpha); atlas[dest+3] = Math.round(alpha*255); }
  }
});

const encoded = await new Promise((resolve,reject)=>{
  const encoder=spawn('ffmpeg',['-v','error','-f','rawvideo','-pixel_format','rgba','-video_size',`${sheet.width}x${sheet.height}`,'-i','pipe:0','-frames:v','1','-c:v','libwebp','-quality','90','-compression_level','6','-f','webp','pipe:1'],{windowsHide:true});
  const chunks=[];let error='';
  encoder.stdout.on('data',chunk=>chunks.push(chunk));encoder.stderr.on('data',chunk=>error+=chunk.toString());
  encoder.on('error',reject);encoder.stdin.on('error',reject);
  encoder.on('close',code=>code===0?resolve(Buffer.concat(chunks)):reject(new Error(error||`WebP encoding exited ${code}`)));
  encoder.stdin.end(atlas);
});
await writeFile('public' + sheet.path, encoded);
console.log(JSON.stringify({ inputHash, outputHash:createHash('sha256').update(encoded).digest('hex'), bounds, frames:sheet.frames, dimensions:[sheet.width,sheet.height], bytes:encoded.length }));
