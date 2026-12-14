# Game assets

The concept art and character models were made with AI tools. The code is written by hand (and with AI help) and is under the MIT license in `LICENSE`.

| Files | Made with | How |
|---|---|---|
| `assets/concept/**` (images) | Seedream (BytePlus ModelArk API, model `dola-seedream-5-5-261028`) | Text prompts in `pipeline/prompts/`, paid API account |
| `assets/textures/ground.jpg` | Seedream | Downscaled from `assets/concept/tex/ground.png` |
| `assets/raw/*.glb` | Tripo3D API v3 (model `v3.1-20260211`; rig and animations by Tripo) | Image-to-3D from the concept images, paid API credits |
| `assets/textures/town.webp` | Seedream | Title art resized from `assets/concept/style/overview.png` |
| `assets/models/{scatter,arc,nova}.glb` | Blender | Procedural geometry and vertex colors from `pipeline/mutants.py` |
| Other `assets/models/*.glb` | Tripo3D output, then `pipeline/optimize.ts` | Simplified mesh, smaller textures, local animation for Skitter and Spitter via `pipeline/creature-motion.ts` |

Each concept image has a sidecar `.json` with its prompt and model.

## Fonts

Bangers Regular and Barlow Condensed Bold are Latin WOFF2 subsets from Fontsource. The SIL Open Font License texts are included in `assets/fonts/`.

## Sound effects

`assets/sfx/*.mp3` come from [freesound.org](https://freesound.org). All are CC0 (public domain, no credit needed). We use the freesound MP3 previews.

| File | Sound |
|---|---|
| `pistol.mp3` | [Pistol Shot](https://freesound.org/s/163456/) by LeMudCrab |
| `mg3.mp3` | [Classic Gunshot](https://freesound.org/s/165390/) by ShawnyBoy |
| `hit.mp3` | [Bullet Blood 4](https://freesound.org/s/138481/) by JustInvoke |
| `zombie_die.mp3` | [Zombie 3](https://freesound.org/s/163446/) by Under7dude |
| `hurt.mp3` | [Man getting hit](https://freesound.org/s/163441/) by Under7dude |
| `pickup.mp3` | [energy](https://freesound.org/s/146727/) by Leszek_Szary |
| `game_over.mp3` | [game over](https://freesound.org/s/133283/) by Leszek_Szary |

## Terms

- The MIT license covers these files only as far as the author holds rights in them.
  In some countries, AI output without enough human authorship has no copyright at all.
- The providers' own terms also apply to their output:
  - Tripo3D: <https://www.tripo3d.ai/terms>. Tripo says paid accounts own their outputs and may use them commercially; free accounts do not.
  - BytePlus ModelArk (Seedream): <https://docs.byteplus.com/en/docs/ModelArk/Terms_and_Conditions>. BytePlus says it does not claim ownership of outputs.
- The providers do not promise that an output is free of third-party rights. If you reuse these assets, check that yourself.

This is a summary, not legal advice. The linked terms are what counts, and they can change.
