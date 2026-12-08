# Promo video kit

This folder builds the 1:1 open data ad for Twitter: the hexagon robot mascot introduces dose.wiki, rides along a screen recording of the live site as it downloads and opens each dataset, then holds an end card with the download and API addresses. The video is 1080x1080 at 30 fps, about 47 seconds, and loops seamlessly.

Use it as the starting point for future promotional videos. The robot, the cave scene, the site recorder, and the audio mixer are all reusable.

## Quick start

Requirements: Node 20 or newer, `ffmpeg` and `ffprobe` on the PATH, and a Chromium build for Playwright. Run `npx playwright-core install chromium` after `npm install` so the browser matches the installed `playwright-core`.

```sh
cd tools/promo-video
npm install
npm run capture          # record the live site into stage/site/ (about 3 minutes)
npm run stills -- 15.9,38.6   # preview single frames into out/stills/
npm run check            # sampled clipping report; read the numbers, see The robot
npm run build            # render the silent video, then mix the audio
```

The finished file is `out/dosewiki-open-data-ad.mp4`. Rendering takes about 90 seconds on an Apple Silicon Mac.

Generated material stays out of Git: `out/`, `stage/site/` (the recorded site frames, about 120 MB), `stage/assets/audio/`, and `node_modules/`. See [Audio](#audio) before the first mix.

## How it works

| Step | Script | Reads | Writes |
| --- | --- | --- | --- |
| Record the site | `scripts/capture-site.mjs` | https://dose.wiki | `stage/site/0000.jpg`... and `stage/site/timeline.json` |
| Render | `scripts/render.mjs video` | `stage/` | `out/*.silent.mp4`, `out/cues.json` (written only after ffmpeg succeeds) |
| Mix | `scripts/mix-audio.mjs` | `out/cues.json`, the audio files | `out/dosewiki-open-data-ad.mp4` |
| Check | `scripts/check-clearance.mjs` | `stage/` | a JSON report on stdout |

- **The stage** (`stage/index.html` and `stage/main.js`) is a three.js scene plus HTML text layers. It exposes `renderAt(t)`, which draws the exact frame for time `t` with no real-time clock. That makes every render deterministic, so a still at 15.9 s always matches the same frame in the video. To watch it play live, serve this folder with any static server and open `stage/index.html?preview`. Use `stage/index.html?t=12` to freeze one moment.
- **The site recording** is a scripted Playwright session at 540x500 and 2x pixel density. It records into `stage/site.capturing/` and replaces `stage/site/` only when the whole run succeeds, so a failed capture keeps the last good one. It lifts the homepage, opens About, clicks each download pill, then opens the JSON files in a custom viewer (`scripts/json-viewer.js`). `scripts/download-tray.js` draws the downloads tray. Every click, scroll, and tab change is logged in `timeline.json`; a download is logged only once the browser has actually started it, and the stage times its captions, cursor bursts, and sounds from those events, so a re-recording stays in sync automatically.
- **The renderer** loads the stage in Chromium, steps `renderAt` through every frame, and pipes screenshots into ffmpeg. After a successful encode it writes the sound cue list for that video to `out/cues.json`. Stills and `cues` mode write `out/cues.preview.json` instead, so a preview never changes the input of the next mix.
- **The mixer** places each sound cue, lays the music under it, adds a cave ambience bed and a synthesized hum, then crossfades the last 0.4 s into the first 0.4 s so the video loops without a seam.

## Timeline

Times are in the rendered timeline. The mixed file is 0.4 s shorter because of the loop crossfade.

| Time | Section | Constants in `stage/main.js` |
| --- | --- | --- |
| 0 to 3.4 s | Robot rises from the cave floor; title, tagline, typed "Please download & reuse our data!"; molecules orbit | `LOOP_PAD`, `WM_T`, `T_INTRO_END` |
| 4.05 to 36.2 s | The site recording plays on a floating panel; the robot rides in the corner; caption pills name each number | `T_SITE_START`, `T_SITE_END`, `CAPTIONS` |
| 36.2 to 46.3 s | Cards fly out and orbit the robot; end card with `dose.wiki/about` and `dose.wiki/api/v1` holds for about 7 s | `T_STATS_END`, `T_TOTAL` |
| last 1 s | Cards return, robot dives out of frame, the cave is empty for the loop join | `T_DIVE`, `LOOP_PAD`, `HIDE_Y` |

To lengthen or shorten the end card, change `T_TOTAL = T_STATS_END + 11.0`. Each second added holds the end card one second longer; nothing else needs to move. Keep it at `+ 6.0` or more: the API pill finishes appearing 2.75 s after `T_STATS_END` and the end card starts fading 1.5 s before `T_TOTAL`, so `+ 6.0` leaves the URLs readable for under 2 s.

## Changing the content

| What | Where |
| --- | --- |
| Caption pills during the site recording | `CAPTIONS` in `stage/main.js` |
| The five 3D file cards and the "+309 coming soon" tab | `fileSpecs` in `stage/main.js` |
| Title, tagline, end card text, URLs | `stage/index.html` (`#tagline`, `#outro`) |
| Typed line in the intro | `wmChars` in `stage/main.js` |
| Which record each JSON tab scrolls to | `file.marks` in `loadJson` in `scripts/json-viewer.js` |
| Order and pacing of the site recording | `scripts/capture-site.mjs` |
| Sound cues | `buildCues` in `stage/main.js` |

Numbers in the captions and cards are typed by hand. Refresh them from the published files before each new cut: `count` in each file under https://dose.wiki/open-data/, and the About page for the rest.

### The "coming soon" count

The count is the number of substance articles that are not public and have not been through human review. An article is not public when its `index_categories` contains `hidden`, or its `priority` is `low` or `hide_for_now` (see `src/schema/substance/substanceVisibilityPolicy.ts`). Run this as a read-only query against the production database, inside `BEGIN READ ONLY`:

```sql
select count(*)
from "substanceIndex"
where coalesce(editorial_review->>'status', 'needed') <> 'completed'
  and (
    exists (select 1 from jsonb_array_elements_text(index_categories) c where lower(trim(c)) = 'hidden')
    or coalesce(priority #>> '{}', 'normal') in ('low', 'hide_for_now')
  );
```

On 2026-12-07 it returned 309, against 267 public articles.

## The robot

`buildBody` in `stage/main.js` builds the mascot from the extruded dose.wiki logo (`stage/assets/logo.svg`). The head is the logo ring; the body is a second copy of the same mesh at 62% scale, turned upside down, with jointed arms (shoulder ball, upper arm, elbow, forearm, hand with thumb) and a force field instead of legs. `makeFace` draws the screen face (expressions: open, happy, wow, love, blush, sparkle). `robotPose(t)` moves it between key poses (`ROBOT_INTRO`, `ROBOT_SITE`, `ROBOT_OUTRO`).

After moving the robot or its arms, run `npm run check` and read the report. It prints the smallest gap found for each pair and the time it happened; a negative number means a hand passes through the head or body, or a card passes through the robot. The command exits normally either way. It samples every second frame and every seventh vertex, so it can miss a brief touch between samples: scrub the frames around any small value with `npm run stills`.

## Audio

The audio files are not committed. Several have licences that do not allow redistribution, and the music has no known licence.

`scripts/mix-audio.mjs` looks for each sound in `stage/assets/audio/` (named like `fc__ui-click-1.m4a`), and copies it there on first use from `$PROMO_AUDIO_DIR/{filmcow,sfx,music/cozy}/<name>.m4a`. Ask the project owner for the sound folder, or point `PROMO_AUDIO_DIR` at your own library with the same names.

| Files | Source | Terms |
| --- | --- | --- |
| `fc__*` | FilmCow Royalty Free Sound Effects Library | Royalty-free, commercial use allowed, no credit needed |
| `sfx__pack-woom`, `pack-woop`, `pack-positive`, `pack-window-open` | UI Sound Effects by lolurio | CC BY 4.0, credit needed |
| `sfx__pack-rise`, `pack-sparkle`, `pack-blip` | Cute, Cozy & Magical UI Sound Effects, Nomagician Music | CC BY 4.0, credit needed |
| `sfx__pack-level-up`, `pack-amb-cave` | HuntSounds, Cozy SFX Volume 1 | Royalty-free, commercial use allowed |
| `music__homebrew-channel` | "The Homebrew Channel" theme, from a fan upload | Unknown. Replace it before any paid or official campaign. |

Credit line for the post: "Sound: lolurio, Nomagician Music, FilmCow, HuntSounds."

Mixer settings, all optional environment variables: `MUSIC` (track name, default `homebrew-channel`), `MUSIC_FILE` (any audio file path, overrides `MUSIC`), `MUSIC_OFFSET` (seconds into the track to start, default 15), `MUSIC_GAIN` (default 0.75), `SFX_GAIN` (default 0.45).

## Gotchas

- **The recording uses the live site.** Re-running `npm run capture` picks up whatever dose.wiki shows that day, including entry counts and file sizes. Check the captions still match afterwards.
- **Each recording must be 30 fps**, the stage's `FPS`. The stage refuses a `timeline.json` with another rate.
- **Homepage start.** The recorder applies a zero transform to `.app-content` before the first frame. Without it the page jumps about 30 px when the scripted lift begins.
- **Long JSON lines wrap** in the Effect Index, Trip Reports, and Glossary tabs only, so the readable text fits on screen. `*_raw` fields stay on one truncated line because they hold page markup and image URLs. SubstanceIndex does not wrap, so its LSD section scrolls exactly as designed.
- **Give each new render its own filename** before sending it to anyone. Video players and previews cache by path and will keep showing the old cut.
- **Random values** come from a seeded generator, so they depend on call order. Adding a `rand()` call early in `stage/main.js` shifts every later random value (dust, rocks, sparks, confetti).
- **Repository rules still apply here**: no code comments in `.js` and `.mjs` files (`bun run lint` enforces this under `tools/`), and no personal data or workstation paths.
- **Publishing** the video, or anything else made here, needs the project owner's approval.

## Ideas for the next video

- Swap the site recording for another flow (a substance page, the interaction checker, a translated mirror) by writing a new `capture-site.mjs` sequence; the stage follows its `timeline.json`.
- Reuse the robot in a short reaction clip: keep `buildCavern`, `buildBody`, and `makeFace`, drop the panel, and drive `robotPose` and the face with new key times.
- For 9:16 vertical, change `SIZE`, the `#frame` size in `index.html`, and the camera framing; the text layers are absolutely positioned and will need new `top` values.
