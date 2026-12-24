#!/usr/bin/env bash
# Rebuild the Kora promo audio: narration -> music -> ducked mix -> mastered WAV.
# Needs: ffmpeg, node, Python 3 with `pip install edge-tts` (first run needs internet).
set -euo pipefail
cd "$(dirname "$0")"

# Find a Python that has edge-tts (override with PYTHON=/path/to/python).
PY=""
for cand in "${PYTHON:-}" python3 py "$HOME/AppData/Local/Programs/Python/Python312/python.exe" python; do
  [ -z "$cand" ] && continue
  if "$cand" -c 'import sys, edge_tts' >/dev/null 2>&1; then PY="$cand"; break; fi
done
if [ -z "$PY" ]; then
  echo "No Python with edge-tts found. Install it with: pip install edge-tts" >&2
  exit 1
fi
echo "python: $PY"

echo "1/5 narration (Edge TTS: en-US-AvaMultilingualNeural, timed phrases)"
"$PY" tts.py

echo "2/5 trim, check timing and polish voice"
node mix_vo.mjs

echo "3/5 synthesize music + sound effects"
node music.mjs

echo "4/5 sidechain duck + mix"
ffmpeg -y -v error -i music.wav -i vo.wav -filter_complex "[0:a]highpass=f=30,volume=-8dB[m];[1:a]asplit=2[vo1][vo2];[m][vo1]sidechaincompress=threshold=0.04:ratio=5:attack=22:release=300:makeup=1[duck];[duck][vo2]amix=inputs=2:normalize=0:weights=1 1,atrim=0:30,afade=t=out:st=29.4:d=0.6[out]" -map "[out]" -ar 48000 -t 30 premix.wav

echo "5/5 master (-14 LUFS, -1.2 dBTP)"
node master_audio.mjs
echo "done: final_audio.wav"
