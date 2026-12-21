# Kite-Fight- — PATANG (पतंग) · Makar Sankranti

A lightweight React 18 + Vite canvas kite-fighting game inspired by Makar Sankranti rooftop *pench* battles. Write your wish on a custom two-tone diamond *patang*, fly it through shifting sunset winds and gusts, cross lines with rival kites, pull (*kheench*) to cut them loose with a loud **"वो काटा!"**, and loot drifting kites to read their wishes.

## Features

- **Custom diamond *patang* & wish:** Choose from 5 bright two-tone swatches and write a short wish (up to 28 characters) rendered right on your kite's upper panel.
- **Tactile kite & rope physics:** Fixed-timestep (`1/60s`) simulation with seeded 2D value-noise wind, periodic gusts, 35-segment Verlet *manjha* ropes, and smooth aerodynamic tilt and tail motion.
- **Rival AI & *pench* cutting:** Compete against concurrent rivals (scaling from 2 to 4 over a session) with wander and attack passes, spark effects, dual contact meters, *kheench* advantage, streak bonuses (`x2+` streak, `+20` points at `3+`), and 3 lives with respawn grace.
- **Looting falling kites:** After cutting a rival kite loose, click or tap it (within 56px, when not in an active *pench*) to loot it for `+5` points, a confetti burst, and its Hindi/Hinglish wish toast.
- **Living sunset sky:** Interpolating sky gradient across the 3-minute session, sinking glowing sun, parallax offscreen-cached clouds, V-formation flapping birds, Indian rooftop skyline silhouette, and wind-swaying bunting.
- **Procedural Web Audio soundscape:** Zero external audio files — synthesized wind bed, *pench* scrape, snap, crowd cheer, loot chime, lose tone, and optional `hi-IN` speech shout, with persistent mute (`localStorage`).
- **Shareable PNG Score Card:** End-of-round canvas-rendered `1080×1350` sunset score card downloaded as `patang-score.png` (no `html2canvas`).
- **Accessible & responsive:** Works across desktop (`1440px`, `1024px`) and mobile (`390px`), supports keyboard play, respects `prefers-reduced-motion`, and persists your best score locally.

## Tech Stack

- **UI:** React 18 (JavaScript, no TypeScript, no Tailwind)
- **Bundler:** Vite 5 (`@vitejs/plugin-react`)
- **Rendering:** HTML5 2D Canvas (DPR capped at `2`)
- **Audio:** Web Audio API (procedural synthesis) + optional Web Speech API (`hi-IN`)
- **Typography:** Google Fonts — *Yatra One* (display, Devanagari + Latin) & *Hind* (400, 600)
- **Zero runtime animation, physics, or screenshot libraries**

## Getting Started

```bash
npm install
npm run dev      # Start local dev server (default: http://localhost:5173)
npm run build    # Build production bundle into dist/
npm run preview  # Preview the production build locally
```

## Controls

- **Desktop mouse:** Move the cursor to steer your kite; hold left click to pull (*kheench*) and cut rival lines.
- **Touch / mobile:** Drag anywhere on the sky to steer; hold the bottom-right **खींच · Pull** button for *kheench*.
- **Keyboard:**
  - **Arrow keys:** Steer your kite
  - **Space:** Hold to pull (*kheench*) — still activates focused buttons normally
  - **P:** Pause / resume
  - **M:** Mute / unmute audio
- **Looting:** Click or tap a falling cut rival kite (within 56px, when no active *pench* contact is occurring) before it drifts off-screen to loot `+5` points and reveal its wish.

## Debug Flags

Append URL query parameters to inspect or test specific states:

| Flag | Default | Description |
| --- | --- | --- |
| `?time=20` | `180` | Set the session duration in seconds |
| `?debug=1` | off | Show debug overlay (FPS, rival count, contact meters, **Spawn rival** button) and enable godmode unless `?godmode=0` |
| `?godmode=1` | off | Prevent the player's line from being cut |
| `?seed=123` | random | Set a deterministic PRNG seed for wind, gusts, and rival spawns |

Flags can be combined, e.g. `/?time=20&debug=1&godmode=1&seed=123`.

## Project Structure

```text
├── index.html              # Page shell, inline SVG kite favicon, Google Fonts
├── package.json            # Dependencies and Vite scripts
├── vite.config.js          # Vite + React plugin config
└── src/
    ├── main.jsx            # React root mount
    ├── App.jsx             # Canvas host and Game instance lifecycle
    ├── index.css           # Plain CSS design system, grain overlay, responsive rules
    ├── game/
    │   ├── Game.js         # Core loop, lifecycle, scoring, loot, debug flags
    │   ├── Wind.js         # Seeded 2D value-noise wind and gust scheduler
    │   ├── Kite.js         # Diamond patang physics, swatches, rendering, wish text
    │   ├── Rope.js         # 35-segment Float64Array Verlet rope simulation
    │   ├── Rivals.js       # Rival AI, wishes, wave scaling, respawn scheduler
    │   ├── Contacts.js     # Segment-segment pench detection, meters, sparks
    │   ├── Sky.js          # Sunset gradient, sun, clouds, birds, skyline, bunting
    │   ├── Particles.js    # Pooled confetti & spark system (reduced-motion aware)
    │   ├── Audio.js        # Procedural Web Audio engine & speech shout
    │   ├── ScoreCard.js    # Offscreen 1080×1350 PNG score card generator
    │   └── input.js        # Pointer, touch Pull, and keyboard input controller
    ├── ui/
    │   ├── Intro.jsx       # Title, wish input, swatch selector, instructions
    │   ├── Hud.jsx         # Score, lives, streak, timer, controls, pop, debug panel
    │   ├── PauseOverlay.jsx
    │   ├── EndCard.jsx     # Session summary, restart, score card download
    │   └── PullButton.jsx  # Touch-only Pull button
    └── utils/
        └── math.js         # RNG, color lerp, segment intersection, text wrapping
```

## Deployment (Vercel)

This project is zero-config on Vercel: import the repository, keep the default Vite preset (`npm run build`, output directory `dist`), and deploy. No `vercel.json` or environment variables are required.

## Credits & License

Built for Makar Sankranti as a clean, zero-bloat browser game — feel free to fork, fly, and celebrate! No external license restriction specified yet; add a `LICENSE` file if you wish to publish under MIT or another license.
