# Promo video

`openfolio-promo.mp4` is a 28-second square ad (1080 × 1080, 60 fps) made for the X feed. It loops, and it makes sense with the sound off.

Everything on screen is the real app. The edits, the signature, the redaction and the spreadsheet are stills captured from OpenFolio. The "No internet" merge was recorded with the network cut. The bank statement and the agreement are made up. The music and sound effects are synthesised by `src/score.py`, so there is nothing to license.

## Posting on X

- Upload the MP4 straight to the post. Do not share it as a link.
- Put the app link in the first reply, or in the ad's website button.
- `poster.png` is a cover image, if you want one.

Post text:

> You just uploaded your bank statement to a stranger's server.
>
> I built 74 PDF tools that never leave your browser. Turn off your Wi-Fi. It still works.
>
> Free and open source.

First reply:

> Try it: https://openfolio-nine.vercel.app
> Code: https://github.com/kesob-six-seven/OpenFolio

## Rebuilding it

You need Node, Playwright with Chromium, ffmpeg, and Python with `numpy`, `scipy` and `opencv-python-headless`.

```bash
npm run build && npx vite preview --port 4173
```

Then, in a second terminal:

```bash
node promo/src/make-pdfs.cjs promo/.work/pdf
node promo/src/capture.cjs promo/.work
python3 promo/src/score.py promo/.work/mix.wav
python3 promo/src/render.py promo/.work promo/openfolio-promo.mp4 --audio promo/.work/mix.wav
```

| File | What it does |
| --- | --- |
| `src/scenes.js` | The edit: every scene, its text and its timing |
| `src/kit.js` | Easing, springs, text reveals, the cursor and footage playback |
| `src/capture.cjs` | Records the real app, step by step |
| `src/render.py` | Motion blur, glow, lens effects, grain and the final encode |
| `src/score.py` | Music and sound effects, on the same timings as the edit |

To change a line of text, edit it in `src/scenes.js` and run the last command again. Use `--from 6 --to 8` to render only a part.
