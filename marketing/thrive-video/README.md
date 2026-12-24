# The $60,000 question

A 30 second film for Thrive Financial (1920x1080, 30 fps), drawn in Python with Cairo. Voice, music and effects were made in ElevenLabs.

Finished film: `thrive-financial-60k-question.mp4`

## Rebuild

    pip install pycairo uharfbuzz fonttools scipy numpy pillow
    python3 film.py render silent.mp4     # about 4 minutes on 4 cores
    python3 audio.py mix.wav
    ffmpeg -i silent.mp4 -i mix.wav -c:v copy -c:a aac -b:a 256k -t 30 -movflags +faststart thrive-financial-60k-question.mp4

Preview one frame: `python3 film.py still 15.4 frame.png`

## Where things are

- `film.py`: scenes, on-screen copy, camera and the voice clock that times everything
- `audio.py`: the mix, timed from the same clock
- `audio/music_a.mp3`: an alternate music take, not used in the film
- `engine.py`: easing, text, glow and drawing helpers
- `assets/`: the logo and fonts (Outfit, Cormorant Garamond, Montserrat, all SIL Open Font License)

All names, accounts and amounts in the film are illustrative.
