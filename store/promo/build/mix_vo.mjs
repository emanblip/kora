// Trim, check and place the narration segments from seg/plan.json, then polish the voice.
// Output: store/promo/build/vo.wav (48 kHz stereo, 30.0 s)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const segDir = path.join(__dirname, 'seg');
const plan = JSON.parse(fs.readFileSync(path.join(segDir, 'plan.json'), 'utf8'));
const segments = plan.segments.slice().sort((a, b) => a.start - b.start);

const run = (args, label) => {
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`ffmpeg failed (${label}):\n${r.stderr}`);
    process.exit(1);
  }
};
const probe = (file) => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return parseFloat((r.stdout || '').trim());
};

// 1. Trim leading and trailing silence so every phrase lands on its exact beat.
const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse';
let prevEnd = -1;
let prevId = '';
const rows = [];
for (const s of segments) {
  const mp3 = path.join(segDir, s.mp3);
  const wav = path.join(segDir, `${s.id}_trim.wav`);
  run(['-i', mp3, '-af', TRIM, '-ar', '48000', '-ac', '1', wav], `trim ${s.id}`);
  const dur = probe(wav);
  if (!(dur > 0.1)) { console.error(`Segment ${s.id} is empty`); process.exit(1); }
  const end = s.start + dur;
  const gap = s.start - prevEnd;
  if (prevEnd >= 0 && gap < 0.05) {
    console.error(`VO timing error: ${s.id} starts at ${s.start.toFixed(2)} s, only ${gap.toFixed(2)} s after ${prevId} ends at ${prevEnd.toFixed(2)} s.`);
    process.exit(1);
  }
  rows.push({ ...s, dur, end, prevId, gap });
  prevEnd = end;
  prevId = s.id;
}
if (prevEnd > 29.4) {
  console.error(`VO timing error: narration ends at ${prevEnd.toFixed(2)} s, too late for the 30 s film.`);
  process.exit(1);
}

console.log('narration timing:');
for (const r of rows) {
  console.log(`  ${r.id.padEnd(4)} ${r.start.toFixed(2).padStart(5)} -> ${r.end.toFixed(2).padStart(5)} s  (${r.dur.toFixed(2)} s, gap ${r.gap >= 0 ? r.gap.toFixed(2) : '—'})  ${r.text}`);
}
console.log(`  ends at ${prevEnd.toFixed(2)} s (${(30 - prevEnd).toFixed(2)} s before the end)`);

// 2. Place every phrase on the 30 s timeline.
const inputs = [];
const filters = [];
const mixIn = [];
segments.forEach((s, i) => {
  inputs.push('-i', path.join(segDir, `${s.id}_trim.wav`));
  const ms = Math.round(s.start * 1000);
  filters.push(`[${i}:a]adelay=${ms}:all=1[a${i}]`);
  mixIn.push(`[a${i}]`);
});
const mix = `${mixIn.join('')}amix=inputs=${segments.length}:normalize=0,aformat=channel_layouts=stereo`;

// 3. Voice polish: clean low end, add presence and air, gentle compression, safety limiter.
const VOICE_CHAIN = [
  'highpass=f=75',
  'equalizer=f=230:t=q:w=1.0:g=-1.5',
  'equalizer=f=1600:t=q:w=1.1:g=0.9',
  'equalizer=f=4200:t=q:w=1.3:g=2.2',
  'highshelf=f=9000:g=1.5',
  'acompressor=threshold=0.07:ratio=2.5:attack=8:release=160:makeup=2.6',
  'alimiter=limit=0.85:attack=3:release=40',
  'apad=whole_dur=30',
  'atrim=0:30'
].join(',');

const filterComplex = `${filters.join(';')};${mix},${VOICE_CHAIN}[out]`;
const out = path.join(__dirname, 'vo.wav');
run([...inputs, '-filter_complex', filterComplex, '-map', '[out]', '-ar', '48000', out], 'mix voice');
console.log('wrote', out, fs.statSync(out).size, 'bytes');
