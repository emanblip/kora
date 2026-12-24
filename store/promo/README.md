# Kora — 30-second promo film

A vertical 30-second promo for Kora. It shows the real product story: a plain request becomes a live website, a follow-up changes it, one-tap starters build a small app, and the finished page is shared with one link while the chat becomes a share card. It ends on the brand, promise and call to action.

## Files

| File | What it is |
| --- | --- |
| `kora-promo-30s.mp4` | Final film: 1080 × 1920, 30 fps, 30.0 s, H.264 + AAC stereo, 13.86 MB, with a soft English caption track (mov_text) inside the file. |
| `kora-promo-30s.srt` | English captions, 16 cues, SubRip format (for uploads and editors). |
| `kora-promo-30s.vtt` | The same cues in WebVTT for `preview.html`. |
| `poster.jpg` | Cover image taken from the final film (1080 × 1920, frame at 0:29.1). |
| `preview.html` | Showcase page and player: hero, chapter list, full script, audio notes and download links. Run `node store/promo/build/serve.mjs`, then open `http://127.0.0.1:4173/preview.html`. |
| `promo.html`, `promo.css`, `promo.js` | Source of the motion design. `window.seek(seconds)` renders any frame. |
| `build/` | Reproducible build scripts: narration, voice mix, music, mastering, frames, preview server. |

## What happens when

| Time | Beat | On screen |
| --- | --- | --- |
| 0–4 s | Hook | Word-by-word title “All it takes is”, typing “idk make a website” with a per-letter pop, orbiting starter chips, a rotating energy arc on the emblem, then an inviting send pulse. |
| 4–10 s | Agent mode | Iris from the send button. Phone opens. A scan beam and shimmering skeleton build the “Daily Wins” page with a live percentage and completion sparks, then the site unfolds. A task is typed, added and checked off. |
| 10–14 s | Follow-up | Plain-words edit. A glowing paint sweep repaints the phone from blue to pale yellow with riding sparks; the heading pops and a gradient underline draws in. |
| 14–18 s | Starters | Starter cards stagger in with hover lifts. A curved cursor taps the Quiz card; the preview slides in, answers “Mars”, the score pops with a +1 and the bar turns green. |
| 18–22 s | Share | Browser card with the public link, link card, chat share card (PNG), copy in one tap with a star-and-ring spark burst, and the “Made with Kora” badge. |
| 22–26 s | Free AI pool | Kilo is rate-limited; a travel spark with a trail runs down the wire, the hub pulses and auto-switches to OVHcloud. Trust cards follow. |
| 26–30 s | Brand | Iris from the hub. Halo and expanding rings, letter-by-letter “kora.”, word-by-word tagline “Say it. See it. Share it.”, CTA with shine and arrow nudge, layered confetti and slow golden dust. |

All seven scenes share the same finishing layer: floating stars, dots and rings, drifting colour blobs and glows, a soft vignette and fine film grain. Motion is driven by `window.seek(t)` only — no CSS animations — so every frame is a pure function of `t` and renders the same in any seek order.

## Captions

- `kora-promo-30s.srt` holds 16 English cues that follow the 16 voiceover phrases in the table below. Cue 1 starts at 0.3 s, slightly before the voice at 0.4 s.
- `kora-promo-30s.vtt` is the WebVTT copy used by `preview.html`; the showcase website keeps its own copy at `store/website/assets/film.vtt`.
- The MP4 also carries the same captions as a soft English subtitle track, added with stream copy so the picture and sound are unchanged. Store uploads can use the MP4 or the SRT.

## Voiceover

Voice: Microsoft Edge neural TTS, `en-US-AvaMultilingualNeural`. The script is split into 16 phrases. Each phrase has its own start time, rate and pitch, so pauses and beats are exact. `build/mix_vo.mjs` trims every phrase, checks the gaps (it fails the build on an overlap) and prints the timing table.

| Time | Scene | Line |
| --- | --- | --- |
| 0:00.4 | Hook | “What if you could build a website,” |
| 0:02.0 | Hook | “just by asking?” |
| 0:04.3 | Agent mode | “Meet Kora.” |
| 0:05.2 | Agent mode | “Free AI that turns plain words into a real, live website.” |
| 0:10.2 | Follow-up | “Change your mind?” |
| 0:11.3 | Follow-up | “Just say so.” |
| 0:12.4 | Follow-up | “Watch it update.” |
| 0:14.1 | Starters | “Portfolio. Quiz. Budget.” |
| 0:16.6 | Starters | “One tap to start.” |
| 0:18.1 | Share | “Then share the page with one link,” |
| 0:20.2 | Share | “or send the chat as a card.” |
| 0:22.1 | Free AI pool | “Four free AI sources.” |
| 0:23.8 | Free AI pool | “One gets busy? Kora switches.” |
| 0:26.2 | Brand | “Kora.” |
| 0:26.9 | Brand | “Say it. See it.” |
| 0:28.3 | Brand | “Share it.” |

The last phrase ends at 28.85 s, which leaves the final hit and 1.15 s of music to close the film.

Voice polish chain (`mix_vo.mjs`): high-pass at 75 Hz, −1.5 dB at 230 Hz, +0.9 dB at 1.6 kHz, +2.2 dB at 4.2 kHz, +1.5 dB high shelf at 9 kHz, gentle 2.5:1 compression, safety limiter at 0.85.

## Audio

- Original instrumental track, 120 BPM in D major, synthesized from scratch in `build/music.mjs` (pad, electric piano, pluck arpeggio with dotted-eighth delay, bass, drums, risers, impacts, UI ticks and chimes). No stock or licensed music.
- Narration is ducked with a sidechain compressor so the voice stays clear.
- Master: **−14.0 LUFS integrated**, **LRA 2.2 LU**, **−1.2 dBTP true peak**, 48 kHz stereo, 30.0 s.
- Encoded MP4 audio (AAC LC, 48 kHz stereo, ~198 kb/s): **−14.0 LUFS**, LRA 2.2 LU, **−0.8 dBFS true peak** (AAC overshoot above the −1.2 dBTP master ceiling).
- Sound effects follow the on-screen actions: typing ticks (one per character at 0.062 s steps), send press, task add, theme change, quiz tap, copy link, failover ping, CTA pop.

## Preview page

`preview.html` is a small self-contained showcase site that uses the same brand fonts and colours as the film:

- Phone-first hero with the vertical player, a big “Play with sound” button, a live “now playing” chapter bar, spec chips and download buttons.
- The player carries the English caption track, and the footer links to the SRT file.
- Seven chapter cards with time ranges. Tap one to jump the film to that beat; the active card follows playback and the player shows the current chapter.
- The full voiceover script, line by line with timestamps.
- Notes on voice, music, mix and delivery, plus poster and download links.

It loads no external resources (fonts are the local `.woff2` files in `assets/fonts/`).

## Rebuild

Needs Node 20+, ffmpeg, Playwright (Chromium), and Python 3 with `edge-tts` for new narration.

```bash
# From the repo root
npm install
npm install --no-save playwright@1.61.1
bash store/promo/build/build_audio.sh            # narration + voice polish + music + master
node store/promo/build/render.mjs frames         # 900 JPEG frames -> build/frames
ffmpeg -y -framerate 30 -i store/promo/build/frames/f_%04d.jpg \
  -i store/promo/build/final_audio.wav \
  -vf "scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv" \
  -c:v libx264 -preset slow -crf 16 -profile:v high -level 4.2 \
  -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 \
  -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart -shortest \
  store/promo/kora-promo-30s.mp4
ffmpeg -y -ss 29.1 -i store/promo/kora-promo-30s.mp4 -frames:v 1 -q:v 2 store/promo/poster.jpg
# Soft English captions inside the MP4 (stream copy, no re-encode)
ffmpeg -y -i store/promo/kora-promo-30s.mp4 -i store/promo/kora-promo-30s.srt \
  -map 0:v:0 -map 0:a:0 -map 1:0 -c:v copy -c:a copy -c:s mov_text \
  -metadata:s:s:0 language=eng -metadata:s:s:0 title="English" \
  -movflags +faststart store/promo/kora-promo-30s.captioned.mp4 && \
  mv store/promo/kora-promo-30s.captioned.mp4 store/promo/kora-promo-30s.mp4
```

The audio build runs five steps: `tts.py` (16 phrases) → `mix_vo.mjs` (trim, timing check, polish) → `music.mjs` → ffmpeg sidechain mix → `master_audio.mjs` (two-pass EBU R128).

Quick look at single moments without rendering all frames:

```bash
node store/promo/build/render.mjs stills 2.4 8.6 12.6 17.3 20.7 24.9 29.1
# open store/promo/promo.html?t=12.6 or promo.html?play=1
```

Preview site and server:

```bash
node store/promo/build/serve.mjs 4173
# http://127.0.0.1:4173/preview.html
```

Generated files (`*.wav`, `*.mp3`, `seg/`, `frames/`, `stills/`, `thumbs/`) are ignored by `build/.gitignore` and are not needed in the deliverable.

## Notes

- The audio was checked by measurement and timing (−14.0 LUFS, true peak, phrase start times), not by ear. Have someone listen once before publishing.

- The UI in the film is a motion-design recreation of the real Kora screens. Copy, colors, logos and feature claims follow the app: built pages get a public link (30-day expiry, “Made with Kora” badge); chats become a 1080px PNG share card, text transcript or native share sheet.
- “Four free AI sources” means the four keyless sources in `shared/catalog.json`: Kilo, OVHcloud, Pollinations and ApiAiFree. The failover scene uses the real source names and a simple “Kilo was busy” story.
- The shared link is shown as the illustrative `kora / s / 8f2c1d`. No real domain or user data is shown.
- All promo files live under `store/promo/` and are separate from the app build.
