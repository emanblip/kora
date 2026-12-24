import asyncio
import json
from pathlib import Path
import edge_tts

# Narration plan for the 30-second Kora promo.
# Each phrase is synthesized on its own so pauses and beats are exact.
# Times are in seconds from the start of the film. mix_vo.mjs checks every gap.
VOICE = "en-US-AvaMultilingualNeural"

SEGMENTS = [
    # Scene 1 — hook (0–4 s). Typing runs 0.52–1.58 s, send press at 3.58 s.
    ("v1a", 0.36, "+8%", "+2Hz", "What if you could build a website,"),
    ("v1b", 2.02, "+6%", "+5Hz", "just by asking?"),

    # Scene 2 — agent builds the page (4–10 s).
    ("v2a", 4.34, "+6%", "+3Hz", "Meet Kora."),
    ("v2b", 5.24, "+8%", "+2Hz", "Free AI that turns plain words into a real, live website."),

    # Scene 3 — plain-words edit (10–14 s). Theme sweep runs 11.55–12.22 s.
    ("v3a", 10.22, "+8%", "+4Hz", "Change your mind?"),
    ("v3b", 11.34, "+8%", "+2Hz", "Just say so."),
    ("v3c", 12.42, "+8%", "+3Hz", "Watch it update."),

    # Scene 4 — one-tap starters (14–18 s). Quiz tap at 16.1 s, Mars tap at 17.05 s.
    ("v4a", 14.10, "+10%", "+2Hz", "Portfolio. Quiz. Budget."),
    ("v4b", 16.62, "+12%", "+3Hz", "One tap to start."),

    # Scene 5 — sharing (18–22 s). Link card at 19.06 s, chat card at 19.56 s, copy at 20.34 s.
    ("v5a", 18.12, "+8%", "+2Hz", "Then share the page with one link,"),
    ("v5b", 20.18, "+8%", "+3Hz", "or send the chat as a card."),

    # Scene 6 — free AI pool (22–26 s). Kilo is busy at 23.48 s, OVHcloud answers at 24.14 s.
    # The trust cards appear on screen; the voice tells the failover story.
    ("v6a", 22.08, "+14%", "+2Hz", "Four free AI sources."),
    ("v6b", 23.78, "+14%", "+3Hz", "One gets busy? Kora switches."),

    # Scene 7 — brand (26–30 s). Tagline lines land at 26.78 s and 26.98 s, CTA at 27.46 s, final hit at 28.0 s.
    ("v7a", 26.22, "+2%", "+2Hz", "Kora."),
    ("v7b", 26.86, "+10%", "+2Hz", "Say it. See it."),
    ("v7c", 28.34, "+6%", "+5Hz", "Share it."),
]

OUT = Path(__file__).resolve().parent
SEG_DIR = OUT / "seg"


async def main():
    SEG_DIR.mkdir(exist_ok=True)
    plan = []
    for sid, start, rate, pitch, text in SEGMENTS:
        path = SEG_DIR / f"{sid}.mp3"
        communicate = edge_tts.Communicate(text, VOICE, rate=rate, pitch=pitch)
        await communicate.save(str(path))
        plan.append({"id": sid, "start": start, "rate": rate, "pitch": pitch, "text": text, "mp3": path.name})
        print(f"{sid:<4} @{start:5.2f}s  {rate:>4} {pitch:>5}  {path.stat().st_size:>6} B  {text}")
        await asyncio.sleep(0.25)
    (SEG_DIR / "plan.json").write_text(json.dumps({"voice": VOICE, "segments": plan}, indent=2), encoding="utf-8")
    print(f"wrote {SEG_DIR / 'plan.json'}")


if __name__ == "__main__":
    asyncio.run(main())
