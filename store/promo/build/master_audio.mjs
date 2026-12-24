// Two-pass EBU R128 mastering for the promo mix.
// Input: premix.wav  ->  Output: final_audio.wav (48 kHz stereo, 30.0 s, -14 LUFS, -1.2 dBTP)
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(__dirname, 'premix.wav');
const output = path.join(__dirname, 'final_audio.wav');
const I = -14, TP = -1.2, LRA = 7;

const pass1 = spawnSync('ffmpeg', ['-hide_banner', '-i', input, '-af', `loudnorm=I=${I}:TP=${TP}:LRA=${LRA}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
const err = (pass1.stderr || '') + (pass1.stdout || '');
const m = err.match(/\{[\s\S]*?"target_offset"[\s\S]*?\}/);
if (!m) { console.error('Could not parse loudnorm output:', err.slice(-1200)); process.exit(1); }
const data = JSON.parse(m[0]);
console.log('pass 1:', data.input_i, 'LUFS, TP', data.input_tp, 'dBTP, LRA', data.input_lra);

const filter = `loudnorm=I=${I}:TP=${TP}:LRA=${LRA}:measured_I=${data.input_i}:measured_TP=${data.input_tp}:measured_LRA=${data.input_lra}:measured_thresh=${data.input_thresh}:offset=${data.target_offset}:linear=true:print_format=summary`;
const pass2 = spawnSync('ffmpeg', ['-y', '-hide_banner', '-i', input, '-af', filter, '-ar', '48000', '-ac', '2', output], { encoding: 'utf8' });
if (pass2.status !== 0) { console.error(pass2.stderr); process.exit(1); }
console.log('mastered ->', output, fs.statSync(output).size, 'bytes');
