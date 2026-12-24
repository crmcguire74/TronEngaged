# Half of what?

A 30 second, 1920x1080, 30 fps film for Thrive Financial. Finished file: `thrive-financial-half-of-what.mp4`.

Everything on screen is generated in code with Remotion, React and three.js. There is no stock footage, no 3D model files and no AI video. The only drawn asset is the Thrive mark (`public/mark.svg`).

## Story

| Time | Shot | Point |
| --- | --- | --- |
| 0:00 | A wedding band, engraved, cut in two | Half of what? |
| 0:05 | Years of paperwork, scanned and put in order | Statements, tax returns and affidavits, analyzed together |
| 0:09 | One plate is $1,000. 100 reported, 160 deposited | The numbers don't always match |
| 0:16 | Light runs from account to account | A missing account can still leave a trail |
| 0:21 | Same assets, then the debts come off | An equal split can look different after debt |
| 0:24 | Gold dust gathers into the mark | Know what you have. Find what's missing. Understand what's at stake. |

All people, accounts and figures are fictional, and the film says so on screen.

## How a frame is made

`src/engine.js` averages 18 to 44 passes per frame. Each pass moves the camera across the lens, the clock across the open shutter and the light across its softbox. Depth of field, motion blur and soft shadows all come from that average. Bloom, lens streaks, film grain and the tone curve go on top.

- `src/clock.js` holds one timeline for picture and sound. Shots and labels are tied to words in the narration.
- `src/scenes/` holds one file per shot.
- `src/Overlay.jsx` holds the type.
- `scripts/audio.py` mixes voice, score and effects from `public/audio` (all made with ElevenLabs).

## Rebuild

Needs Node, Python with NumPy, ffmpeg and Chrome. Set `CHROME` to your Chrome path if it is not at `/opt/pw-browsers/chromium`.

```bash
npm install
```

```bash
npm run still -- out/stills 1 4.8 15.5 29
```

```bash
npm run film
```

Frames are saved as they finish, so an interrupted render picks up where it stopped. Without a GPU the full film takes roughly an hour on 4 cores.

Remotion is free for individuals and companies of up to three people. Larger companies need a [Remotion license](https://remotion.dev/license).
