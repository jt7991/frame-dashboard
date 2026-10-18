import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AnnexBGuard, ffmpegArgs, parsePlaylist, probeVideoCodec } from '../dist/media.js';
import { Relay } from '../dist/relay.js';

const exec = promisify(execFile);
const playlist = (lines) => '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:0\n' + lines;

test('codec probe corrects mislabeled parameter sets without losing fragmented input or leaking listeners', async () => {
  for (const [reported, actual, header] of [[0, 1, [0x40, 0x01]], [1, 0, [0x67, 0x42]], [0, 0, [0x67, 0x42]], [1, 1, [0x42, 0x01]]]) {
    for (const start of [[0, 0, 1], [0, 0, 0, 1]]) {
      const raw = Buffer.from([...start, ...header, 0x0c, 0x11]);
      const video = Readable.from([...raw].map(byte => Buffer.from([byte])));
      assert.equal(await probeVideoCodec(video, reported, AbortSignal.timeout(1000)), actual);
      assert.equal(video.listenerCount('readable'), 0);
      const chunks = []; for await (const chunk of video) chunks.push(chunk);
      assert.deepEqual(Buffer.concat(chunks), raw);
    }
  }
  const video = new Readable({read() {}}), abort = new AbortController();
  const pending = assert.rejects(probeVideoCodec(video, 0, abort.signal), /live_startup_exceeded_15_seconds/);
  abort.abort(); await pending;
  for (const event of ['readable', 'end', 'error']) assert.equal(video.listenerCount(event), 0);
  video.destroy();
  for (const raw of [Buffer.from('not raw video'), Buffer.from([0,0,0,1,0xc0,1]), Buffer.alloc(0)]) {
    await assert.rejects(probeVideoCodec(Readable.from([raw]), 0, AbortSignal.timeout(1000)), /video_is_not_raw|video_header_unavailable/);
  }
  await assert.rejects(probeVideoCodec(Readable.from([]), -1, AbortSignal.timeout(1000)), /unsupported_video_codec/);
});

test('only complete playlist entries are uploadable; .tmp and path traversal cannot escape', () => {
  assert.deepEqual(parsePlaylist(playlist('#EXTINF:2.000000,\nsegment-000.ts\n#EXTINF:2.0,\nsegment-001.ts')), [
    { sequence: 0, duration: 2, filename: 'segment-000.ts' },
  ]);
  assert.equal(parsePlaylist(playlist('#EXTINF:2.0,\n')).length, 0);
  for (const body of ['#EXTINF:2,\n../private.ts\n', '#EXTINF:2,\nsegment-000.ts.tmp\n',
    '#EXTINF:2,\nsegment-001.ts\n', '#EXTINF:6.1,\nsegment-000.ts\n', '#EXTINF:0.01,\nsegment-000.ts\n']) {
    assert.throws(() => parsePlaylist(playlist(body)));
  }
});

for (const [codec, format] of [[0, 'h264'], [1, 'hevc']]) {
test(`FFmpeg args transcode ${format} to bounded silent baseline H264 HLS with a fixed GOP`, () => {
  const args = ffmpegArgs(codec, 15, 'C:\\private video');
  const value = (flag) => args[args.indexOf(flag) + 1];
  for (const [flag, expected] of Object.entries({ '-f': format, '-c:v': 'libx264', '-profile:v': 'baseline', '-pix_fmt': 'yuv420p',
    '-g': '30', '-keyint_min': '30', '-hls_time': '2', '-hls_segment_type': 'mpegts', '-t': '45' })) assert.equal(value(flag), expected);
  assert.ok(args.includes('-an')); assert.equal(args.filter((arg) => arg === '-i').length, 1);
  assert.match(value('-vf'), /1280/); assert.match(value('-vf'), /720/);
  const bottom = ffmpegArgs(codec, 15, '.', 'bottom-half');
  assert.ok(bottom[bottom.indexOf('-vf') + 1].startsWith('crop=iw:trunc(ih/4)*2:0:ih-trunc(ih/4)*2,'));
  assert.match(value('-hls_flags'), /temp_file/);
  for (const unknown of [-1, 2, NaN]) assert.throws(() => ffmpegArgs(unknown, 15, '.'), /unsupported_video_codec_requires_H264_or_H265/);
  assert.throws(() => ffmpegArgs(codec, 0, '.'), /invalid_video_framerate/);
});
}

test('raw stream guard accepts split Annex B start codes and rejects containers', async () => {
  const input = [Buffer.from([0, 0]), Buffer.from([0, 1, 0x67, 0x42, 0, 0x1f])];
  const output = [];
  const guard = new AnnexBGuard(); guard.on('data', (chunk) => output.push(chunk));
  await pipeline(Readable.from(input), guard);
  assert.deepEqual(Buffer.concat(output), Buffer.concat(input));
  const invalid = new AnnexBGuard(); invalid.resume();
  await assert.rejects(pipeline(Readable.from([Buffer.from('not MP4 or h264')]), invalid), /video_is_not_raw_Annex_B_H264/);
});

test('HEVC guard handles split two-byte headers and rejects malformed, truncated and container input', async () => {
  for (const prefix of [[0, 0, 1], [0, 0, 0, 1]]) {
    const raw = Buffer.from([...prefix, 0x40, 0x01, 0x0c]); // VPS, layer 0, temporal_id_plus1 1
    for (let split = 1; split < raw.length; split++) {
      const output = [];
      const guard = new AnnexBGuard(1); guard.on('data', (chunk) => output.push(chunk));
      await pipeline(Readable.from([raw.subarray(0, split), raw.subarray(split)]), guard);
      assert.deepEqual(Buffer.concat(output), raw);
    }
  }
  for (const raw of [Buffer.from('not raw HEVC'), Buffer.alloc(0),
    Buffer.from([0, 0, 0, 1, 0x40]), // missing second header byte
    Buffer.from([0, 0, 0, 1, 0xc0, 0x01]), // forbidden bit
    Buffer.from([0, 0, 0, 1, 0x40, 0x00]), // temporal_id_plus1 must not be zero
    Buffer.from([0, 0, 0, 1, 0x67, 0x42])]) { // H264 SPS / reserved HEVC NAL type
    const guard = new AnnexBGuard(1); guard.resume();
    await assert.rejects(pipeline(Readable.from([raw]), guard), /video_is_not_raw_Annex_B_H265/);
  }
  const h264 = new AnnexBGuard(0); h264.resume();
  await assert.rejects(pipeline(Readable.from([Buffer.from([0, 0, 0, 1, 0x40, 0x01])]), h264), /video_is_not_raw_Annex_B_H264/);
  assert.throws(() => new AnnexBGuard(-1), /unsupported_video_codec/);
});

for (const [codec, format, fixtureEncoder, reportedCodec = codec] of [[0, 'h264', 'libx264'], [1, 'hevc', 'libx265'], [1, 'hevc', 'libx265', 0]]) {
for (const [crop, camera] of [['none'], ['top-half'], ['top-half', 'top'], ['bottom-half', 'bottom']]) {
test(`real ${format}${reportedCodec !== codec ? ' with incorrect H264 metadata' : ''} ${camera ? 'manual ' : ''}${crop} FFmpeg fixture produces independently decodable <=720p silent baseline H264 two-second segments`, { timeout: 30_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frame-eufy-media-'));
  const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
  const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
  try {
    const rawPath = join(dir, `fixture.${format}`);
    const fixture = crop !== 'none'
      ? 'color=c=red:size=1920x2160:rate=20,drawbox=x=0:y=ih/2:w=iw:h=ih/2:color=blue:t=fill'
      : 'testsrc2=size=1920x1080:rate=20';
    await exec(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', fixture, '-t', '6',
      '-an', '-c:v', fixtureEncoder, '-preset', 'ultrafast',
      ...(codec === 1 ? ['-x265-params', 'pools=1:frame-threads=1:log-level=error'] : []),
      '-pix_fmt', 'yuv420p', '-f', format, rawPath], { timeout: 15_000 });
    const raw = await readFile(rawPath);
    const uploads = [], stops = [];
    let discardedAudio = 0, driverStops = 0;
    const driver = {
      async open() {
        const audio = Readable.from([Buffer.from('audio must never reach uploads')]);
        audio.on('data', (chunk) => { discardedAudio += chunk.length; });
        return { video: Readable.from([raw]), audio, codec: reportedCodec, fps: 20 };
      },
      async stop() { driverStops++; },
    };
    const api = {
      async createEvent(event) {
        if (camera) {
          assert.equal(event.kind, 'manual'); assert.equal(event.eventId, 'fixture-command'); assert.equal(event.commandId, 'fixture-command');
          assert.equal('camera' in event, false);
        } else {
          assert.match(event.eventId, /^[a-f0-9-]{36}$/); assert.equal(event.kind, 'ring');
        }
        return { id: 'hardware-free-fixture', expiresAt: new Date(Date.now() + 60_000).toISOString() };
      },
      async upload(_id, sequence, duration, bytes) { uploads.push({ sequence, duration, bytes }); },
      async stop(id) { stops.push(id); },
    };
    const relayConfig = { serial: 'test', ffmpeg, tempDir: dir, videoCrop: camera === 'top' ? 'none' : camera === 'bottom' ? 'top-half' : crop };
    const start = (relay) => camera ? relay.request({ id: 'fixture-command', camera, expiresAt: new Date(Date.now() + 25_000).toISOString() }) :
      relay.signal('test', true, 'ring');
    const relay = new Relay(relayConfig, driver, api);
    assert.equal(start(relay), true);
    assert.equal(await relay.idle(), true);
    assert.equal(uploads.length, 3);
    assert.deepEqual(uploads.map((segment) => segment.sequence), [0, 1, 2]);
    assert.ok(discardedAudio > 0); assert.equal(driverStops, 1); assert.deepEqual(stops, ['hardware-free-fixture']);
    for (const segment of uploads) {
      assert.ok(segment.bytes.length <= 2_000_000);
      assert.equal(segment.bytes[0], 0x47, 'MPEG-TS sync byte');
      assert.ok(Math.abs(segment.duration - 2) < 0.1);
      const path = join(dir, `proof-${segment.sequence}.ts`); await writeFile(path, segment.bytes);
      const { stdout } = await exec(ffprobe, ['-v', 'error', '-show_entries',
        'stream=codec_name,codec_type,profile,pix_fmt,width,height:format=duration', '-of', 'json', path], { timeout: 5000 });
      const probe = JSON.parse(stdout);
      assert.equal(probe.streams.length, 1, 'no audio stream');
      const video = probe.streams[0];
      assert.equal(video.codec_name, 'h264'); assert.match(video.profile, /Baseline/);
      assert.equal(video.pix_fmt, 'yuv420p'); assert.equal(video.width, 1280); assert.equal(video.height, 720);
      assert.ok(Math.abs(Number(probe.format.duration) - 2) < 0.1);
      await exec(ffmpeg, ['-v', 'error', '-i', path, '-f', 'null', '-'], { timeout: 5000 });
      if (crop !== 'none') {
        const { stdout: pixels } = await exec(ffmpeg, ['-v', 'error', '-i', path, '-frames:v', '1',
          '-vf', 'scale=8:8', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { timeout: 5000, encoding: 'buffer' });
        assert.equal(pixels.length, 8 * 8 * 3);
        for (let pixel = 0; pixel < pixels.length; pixel += 3) {
          const selected = crop === 'top-half' ? 0 : 2;
          const other = crop === 'top-half' ? 2 : 0;
          assert.ok(pixels[pixel + selected] > 200 && pixels[pixel + 1] < 40 && pixels[pixel + other] < 40,
            `only the ${crop === 'top-half' ? 'red upper' : 'blue lower'} camera must remain`);
        }
      }
    }
    const attempted = [];
    const failing = new Relay(relayConfig, driver, {
      ...api,
      async upload(_id, sequence) { attempted.push(sequence); if (sequence === 1) throw new Error('simulated upload failure'); },
    });
    start(failing); assert.equal(await failing.idle(), false);
    assert.deepEqual(attempted, [0, 1], 'failure cannot skip forward to sequence 2');
    assert.equal(driverStops, 2); assert.equal(stops.length, 2);
    assert.ok((await readdir(dir)).every((name) => !name.startsWith('live-')), 'both sessions remove all temporary video');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
}
}
