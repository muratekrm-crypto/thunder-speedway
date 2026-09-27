# Thunder Speedway

A NASCAR-style superspeedway racing game that runs entirely in the browser.
One HTML file contains the whole game: a 2.43-mile banked tri-oval, ten
selectable Cup-style stock cars, nine AI drafting rivals, a real vehicle
dynamics model, procedural V8 audio and a broadcast-style HUD, rendered with
Three.js at up to 2560×1440 (2K Ultra is the default graphics mode).

Teams, sponsors and drivers are fictional — real NASCAR branding is licensed
property — but the color blocking follows the classic stock-car designs.

## Play

Open `dist/thunder-speedway.html` in a desktop browser (Chrome, Edge,
Firefox, Safari). It is self-contained and works offline. Click once so the
page has keyboard focus, then press Enter.

From source (ES modules need a static server):

```
cd thunder-speedway
python3 -m http.server 8000      # then open http://localhost:8000
```

Rebuild the single file after editing `src/`: `node build.js`

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Throttle |
| S / ↓ | Brake · reverse |
| A · D / ← · → | Steer |
| C | Camera: chase · close chase · hood |
| R | Reset onto the track |
| M | Mute audio |
| Esc | Pause / back |
| Enter | Confirm / start |

Car select offers laps (5/10/20), graphics preset (2K Ultra / Native /
Performance) and driving assists (Full / Light / Off). You start P10 of 10.

## The driving

The player car is a dynamic single-track model: per-axle slip angles produce
smoothly saturating tire forces; yaw inertia integrates them; normal load
grows with bank angle, cornering load and downforce, so the 31° turns are
nearly flat-out at speed while the flat apron is not. Engine power against
quadratic drag tops out near 200 mph alone; a tow (the DRAFT indicator) cuts
drag up to 25% and is worth 15+ mph — the way past the AI is the classic
run-and-slingshot. Throttle and brake apply with rise/fall rates, and the
steering wheel gets heavier with speed. Assists: a speed-scaled line assist
follows a fraction of the track curvature when you aren't steering and a
"spotter keel" eases the car off the fence — both fade the moment you steer
(Light = half strength, Off = none). Car-to-car bumps transfer speed, wall
contact scrubs speed, throws sparks and shakes the camera.

## The field

Nine AI drivers hold a racing line, form drafting trains, pick a lane to
slingshot slower cars, check up when boxed in, and defend within their
skill. Each entry has its own pace, draft efficiency and lane preference, plus
a subtle pack-balancing term that keeps the race alive without teleporting.

## How the cars are built

Everything is generated at load time. Twelve design stations are Catmull-Rom
interpolated, densified at the axles, and sculpted with real wheel openings
and fender flares, then lofted through 68-point rings with fixed texture
landmarks so livery zones stay calibrated. Three manufacturer silhouettes
(Falcon GT / Stallion V8 / Comet SS) with matching headlight and taillight
designs. Glass is painted tinted and made partly transparent through the
alpha map, so the 3D interior — roll cage, seat, helmet, dash, steering
wheel — shows through. Paint is full clearcoat with a roughness map (orange
peel, mirror glass, matte rockers) under a PMREM environment. Tires are lathed
profiles with sidewall lettering; rims are dished lathes with spokes, lip,
lug, and a rotor and caliper behind them. Ten liveries with logotypes,
NASCAR-style number typography, driver name plates, contingency decals.

## Using real 3D car models (Sketchfab etc.)

Any glTF/GLB car can replace one of the ten procedural cars. The loader
auto-fits it to the Cup-car footprint, orients the nose, grounds it, upgrades
paint-like materials to clearcoat, and rigs wheels found by node name
(wheel/tire/rim) or by shape and corner position.

1. Download the model (on Sketchfab: **Download 3D Model → glTF** while
   logged in; note the license — most are Creative Commons Attribution).
2. Unzip into `models/<name>/` (Sketchfab gives `scene.gltf` + `scene.bin` +
   `textures/`).
3. For the single-file build, pack it: `node tools/pack-glb.js
   models/<name>/scene.gltf models/<name>.glb`
4. Describe it in `models/manifest.json`:

   ```json
   { "cars": [
     { "slot": 4, "file": "charger43.glb", "forward": "+z", "up": "+y",
       "length": 5.3, "num": 43, "sponsor": "…", "team": "…", "driver": "…",
       "make": "…", "primary": "#1c5fd6", "secondary": "#d92d2d", "accent": "#fff",
       "license": "CC BY 4.0", "author": "…", "source": "https://sketchfab.com/…" }
   ] }
   ```

   `slot` is the roster car replaced (0–9); `forward`/`up` are the model's
   own axes; any roster field can be overridden so the HUD matches the livery.
5. `node build.js` embeds `.glb` models in `dist/thunder-speedway.html`
   (about 11 MB fits; serving the folder has no limit).

## Repository map

```
thunder-speedway/
  index.html        UI shell + HUD styling (dev entry, ES modules)
  src/util.js       math + canvas helpers
  src/track.js      track math (s/d coordinates), ribbon sweep
  src/world.js      sky, lights, environment map, surface, stands, props
  src/liveries.js   roster, livery / alpha / roughness painter, decals
  src/wheels.js     lathed tire + rim + brake
  src/car.js        body loft, interior, parts, assembly
  src/physics.js    player vehicle dynamics + assists
  src/ai.js         AI drivers + contact resolution
  src/audio.js      procedural engine / wind / crowd / impacts
  src/hud.js        menus, leaderboard, minimap, results
  src/models.js     glTF/GLB import pipeline
  src/main.js       renderer, 2K pipeline, cameras, race state machine
  build.js          single-file build (classic scripts, CSP-safe)
  tools/pack-glb.js pack a multi-file glTF into one .glb
  vendor/           three.module.min.js r170, GLTFLoader (patched), license
  models/           real car models + manifest
  dist/             the playable single file
```
