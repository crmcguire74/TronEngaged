# See the whole picture

30 second benefits film for Thrive Financial. 1920x1080, 30 fps, H.264 + AAC.
Finished file: `thrive-financial-see-the-whole-picture.mp4`

Everything on screen is code: Remotion for the timeline and type, three.js for the 3D, a small accumulation renderer for depth of field, motion blur and soft shadows.

## Story

The idea is focus. The film opens as a blur of lights and ends sharp. Every cut is a focus pull.

| Time | Scene | Benefit |
| --- | --- | --- |
| 0:00 | A blur of lights resolves, half first, into the title | See the whole picture |
| 0:06 | Home, retirement, business, accounts and debts glide onto one stage | Everything in one place |
| 0:11 | 36 monthly statements turn to gold, three stay dark | Know what's still missing |
| 0:15 | Threads of light run from $60,000 to the exact line on each record | See where each finding came from |
| 0:19 | Seven coins cross a balance and the beam comes level | Know what you keep before you sign |
| 0:25 | The lights set into the Thrive mark | Organized. Informed. Ready. |

## Figures (fictional, labelled on screen)

- Assets $900,000 (480 + 240 + 120 + 60), debts $260,000 (200 + 60), net $640,000
- Deposits $160,000 less reported income $100,000 leaves $60,000, shown as unresolved until explained
- One coin is $10,000. $250,000 and $390,000 become $320,000 each after a $70,000 equalization payment, shown as one scenario

## Build

```
npm install
scripts/film.sh            # frames, mix and MP4. About 40 minutes on 4 CPU cores
node scripts/render.mjs still out/test 0.5 5.2 14.8    # preview single frames
```

`CHROME` sets the browser path. ffmpeg and Python with numpy are needed for the mix.

## Where things are

- `src/vo.json` places each voice phrase. Picture and sound both read it
- `src/clock.js` shot boundaries, score hits, easing
- `src/engine.js` renderer. `src/lights.js` points of light with analytic lens blur
- `src/scenes/` one file per scene. `src/Overlay.jsx` all type
- `scripts/audio.py` voice, score and effects mix, -15 LUFS

Voice, score and effects were generated with ElevenLabs. Fonts: Cormorant, Outfit, Montserrat (SIL Open Font License). Check the Remotion license terms for company use.
