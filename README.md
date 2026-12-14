# End of the World

An isometric twin-stick shooter in the browser. Survive endless waves in a ruined town. The Rot King comes back every fifth wave, and each wave after the fifth is tougher.

![Survivor, zombie, Skitter, Spitter, Brute and Rot King in the game renderer](docs/monster-lineup.jpg)

## Play

Run `npm run dev` and open <http://localhost:8765>. The game uses Python's static HTTP server and loads Three.js from unpkg. No build step is required.

| Action | Controller | Keyboard and mouse | Touch |
|---|---|---|---|
| Move | Left stick | WASD | Drag left half |
| Aim and fire | Right stick | Aim with mouse, hold left button | Drag right half |
| Dash and shock | A | Space or right click | Dash button |
| Change weapons | LB / RB | 1–5, Q / E or wheel | Tap weapon |
| Toggle automatic aim and fire | Y | F | Target icon |
| Pause | Start | Esc or P | Pause button |
| Select | D-pad up/down and A | Click, arrows and Enter, or 1–3 for perks | Tap |

## Surviving the horde

- Zombies split into three minis. Skitters zigzag, flying Spitters keep their distance, and Brutes charge along the red lanes. The Rot King alternates charges with projectile fans and speeds up below half health.
- Dash through danger to avoid damage and shock nearby enemies at takeoff. The yellow stripes mark the edge of the arena.
- You start with only the pistol, which has unlimited shots. Monsters drop the other weapons. Switch to the MG3 for rapid fire, Scatter for a short fan of pellets, Arc to chain through four targets, or Nova for area damage. Empty weapons switch back to the pistol.
- Walk over weapon crates (the ring shows the weapon color) to get that weapon with full ammo, or green crosses for health. Pick one perk between waves. Each new wave also restores 10 HP and some ammo.
- Chain kills within 2.5 seconds to score up to 5× points. Taking a hit breaks the chain. Best score, sound and auto-fire preferences are saved in the browser.

## Development

Run `npm test` for motion, combat, and full-run tests. `arena.js` contains the rules and tuning, `movement.js` handles motion, and `game.js` connects the simulation to Three.js, sound, inputs and menus.

## Make assets

The Scatter, Arc and Nova models are generated locally with Blender. Run `blender -b -P pipeline/mutants.py` from the repository root to regenerate them. The script exports selected meshes and leaves the original scene objects intact.

All four new monsters use the original zombie and survivor concept images as Seedream references. Tripo creates a textured model for each, plus a rig and walk cycle for the Brute and Rot King. Optimization adds the Skitter’s scuttle and Spitter’s wing motion from `pipeline/creature-motion.ts`. Those motions are fitted to the checked-in meshes and may need adjustment if you regenerate the geometry.

To rebuild from existing raw assets without API calls, run `npm run optimize -- <id>` for `skitter`, `spitter`, `brute` or `king`. The concept and Tripo generation steps below incur charges. See `ASSETS.md` for provenance and licenses.

```sh
npm install
cp .env.example .env               # add your API keys
npm run concept -- <id>            # pipeline/prompts/<id>.yaml → assets/concept/<id>.png (Seedream)
npm run tripo -- <id>              # concept image → assets/raw/<id>.glb (Tripo, costs credits)
npm run optimize -- <id>           # → assets/models/<id>.glb (what the game loads)
```

## License

Code: MIT (`LICENSE`). AI-generated assets: see `ASSETS.md`.
