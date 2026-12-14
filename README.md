# Legend of the Five Crystals — Emerald Forest

A playable single-player encounter built from the supplied game concept. It includes one forest stage and one boss. There was no existing game checkout in the supplied workspace. The Phaser adapter is self-contained so it can be reused separately.

## Play

Extract the archive and open **offline/index.html** in a modern browser. All assets, fonts, Phaser and PixelFX are embedded. If your browser blocks local HTML, use the development server below. Browsers can restrict saved progress on local files.

Defeat the two slimes and two goblins and collect the three floating purple shards. Open the optional chest for gold and potions. When the Ancient Treant awakens, leave the red circles before its fist lands. Below half health it attacks more often and can summon reinforcements. Take the green crystal to bank your run. Level, EXP, gold, completed runs and preferences are saved locally on that browser. An unfinished encounter restarts on refresh.

| Action | Desktop | Touch |
|---|---|---|
| Move | WASD, arrows or click ground | Stick or tap ground |
| Approach and strike once | Click an enemy | Tap an enemy |
| Slash and spin combo | Hold J | Hold the sword |
| Roll | Space | Double chevron |
| Fireball, Frost Nova, Heal, Blink | 1, 2, 3, 4 | Spell icons |
| HP, MP potions | Q, R | Red and blue bottles |
| Open chest | E near it, or click chest | Tap chest |
| Inventory, skills, map | I, K, M | Backpack, book, mini-map |
| Help and pause | H, Esc | Settings gear |

Fireball aims at the nearest enemy. Sword attacks use the movement direction, or turn toward a nearby enemy when stationary. Move to direct a roll or Blink. Toggle sound, shake, reduced effect drawing and English or Thai from the gear. The game uses the browser language initially.

## Build and test

Use Node 22.12+ and npm. Run these commands in the extracted source folder.

```sh
npm ci
npm run dev
npm run build
npm run offline
npm test
```

The development server prints its local address. Stop it with Ctrl+C or run the other commands in another terminal. Serve `dist/` as static files for production. The offline build goes into `offline/`. The ZIP download button belongs to the hosted preview only.

The browser tests use Chromium via playwright-core and a temporary Vite server. Set `CHROMIUM_PATH` if Chromium is outside /usr/bin/chromium and the Playwright browser cache. The tests advance the Phaser clock at 30 frames per second and use keyboard, mouse and multi-touch input. They check impact timing, HP and MP changes, projectile collisions, both boss patterns, drops, victory, replay, persistence and texture counts. Set `CAPTURES` to an existing directory to save combat screenshots. Mobile testing uses emulation. Profile on target phones before setting performance guarantees.

## Reuse PixelFX

The dependency in package.json pins patch-gg/pixelfx 0.3.1 at 5294518ce7c72e48b6100a744596e0acf57f2826. The game imports only the desired modules. Copy `src/effects.ts` and `src/pixelfx.d.ts` into a Phaser 3 project with that dependency. Construct one PixelEffects per scene and update it with **seconds**. The scene owns its clock. Pause both effects and actors during hit-stop.

```ts
// Inside a Phaser.Scene, with this.effects typed as PixelEffects
create() {
  this.effects = new PixelEffects(this)
}
onCast(x: number, y: number) {
  this.effects.play('ice', x, y, { layer: 'split', params: { reach: 104 } })
}
update(_now: number, deltaMs: number) {
  this.effects.update(deltaMs / 1000)
  this.effects.render(this.cameras.main.worldView)
}
```

- Anchors are in world pixels. Actor feet are the origin for most effects. Use a follow point for moving projectiles. Release a looping handle at despawn and discard the reference. One-shots release themselves.
- Split layers use depth 1 behind actors and 500 in front by default. Adapt these depths if your actor range differs. The optional depth parameter changes the front layer.
- The fixed pool has 39 slots in several sizes. Each slot reuses its Phaser images, CanvasTextures, PixelFX color/light buffers and ImageData. Each emission gets a fresh PixelFX simulation because its internal particles have no public reset method. An exhausted pool skips the new visual and increments dropped. Hit detection and rewards stay independent.
- The 120 Hz scene step drives actions, effects and damage together. Calls to render use the latest simulated state. Coarse pointers and the reduced mode cap combat drawing at 30 Hz and ambience at 18 Hz. Desktop impact frames draw at up to 60 Hz and longer tails at 30 Hz. Off-camera effects keep time without rasterizing.
- The scene reads PixelFX act hit keys for the sword, spin, frost and blink arrival. Check the internal timing constants for earth spike, lightning, frost spread and healing in the pinned library before upgrading. Blink and disintegration use silhouette masks sampled from the corresponding atlas frames.
- See `src/forest.ts` for attack windows, collisions, AI and item events. `src/rules.ts` holds balance values. `src/input.ts` buffers commands. `src/hud.ts` and `src/style.css` manage the responsive HUD. The game uses a 640 × 360 world and a 1280 × 720 Phaser canvas.

## Assets and attribution

The forest, icon artwork and character pose drawings were generated for this project. The source sheets were separated into state rows, then Sprite-Gen 4.4.0 (aldegad/sprite-gen, 42a5a497) performed chroma cleanup, connected-component extraction, atlas composition and inspection. The two PNG sheets each use four rows of four 144 × 144 cells. Kai's rows contain idle, run, attack and special poses. The second sheet contains slimes, goblins, the Treant and chest states. Horizontal directions mirror the poses. Movement and combat support arbitrary directions.

All 20 PixelFX modules render with live code. Static artwork is used for scenery, poses and HUD icons. Sounds are generated with Web Audio. PixelFX, Phaser, EventEmitter3, Nunito, Bree Serif and Mitr licenses and notices are in public/licenses and copied into both builds. PixelFX includes work credited to Patch, Hugo Duprez and rehan-remade. The Patch gallery font is not used.
