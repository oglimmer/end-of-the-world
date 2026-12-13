# End of the World

A cute comic-style zombie shooter in the browser. Isometric 3D view, twin-stick controls. Three.js in one `index.html`, no build step.

## Play

The page must be served over HTTP (it loads models with `fetch`):

```sh
npm run dev        # python3 -m http.server 8765
```

Open <http://localhost:8765>.

| | Controller | Keyboard + mouse | Touch (phone) |
|---|---|---|---|
| Move | Left stick | WASD | Thumb on left half |
| Aim + shoot | Right stick (shoots while pushed) | Mouse aims, hold button to shoot | Thumb on right half (shoots while pushed) |
| Restart | A | Click | Tap |

- Big zombies split into 3 small ones. Small ones leave a corpse.
- Walk over an **MG3** box: a machine gun for 30 seconds.
- Movement accelerates and brakes, with gradual body turns and a smooth follow camera. A light stick push walks slowly; aiming stays immediate. Animation pace follows movement speed, including backpedaling.

Run the movement checks with `npm test`. Speed, acceleration, braking and turn rates are tuned near the top of `index.html`; the shared motion helpers live in `movement.js`.

## Make assets

Art comes from Seedream (images) and Tripo3D (3D models). See `ASSETS.md` for the terms.

```sh
npm install
cp .env.example .env               # add your API keys
npm run concept -- <id>            # pipeline/prompts/<id>.yaml → assets/concept/<id>.png (Seedream)
npm run tripo -- <id>              # concept image → assets/raw/<id>.glb (Tripo, costs credits)
npm run optimize -- <id>           # → assets/models/<id>.glb (what the game loads)
```

## License

Code: MIT (`LICENSE`). AI-generated assets: see `ASSETS.md`.
