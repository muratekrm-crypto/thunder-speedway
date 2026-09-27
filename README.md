# Thunder Speedway

A NASCAR-style stock car racing game that runs in the browser: ten Next Gen
cup cars, a 2.46-mile tri-oval superspeedway with 31° banking, AI drivers that
draft, pass and block, and a rolling start behind the pace car. Everything —
the car bodies, liveries, track, grandstands, sky and engine sounds — is
generated in code at load time, so the whole game is one self-contained HTML
file with no external downloads.

## Play

Open `dist/thunder-speedway.html` in a desktop browser (Chrome, Edge, Firefox
or Safari with WebGL 2).

| Control | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle | `W` / `↑` | Right trigger |
| Brake | `S` / `↓` / `Space` | Left trigger |
| Steer | `A` `D` / `←` `→` | Left stick |
| Change camera (chase, close, roof cam, hood, TV) | `C` | |
| Reset a spun or stalled car | `R` | |
| Pause | `Esc` / `P` | |
| Mute | `M` | |

Phones and tablets get on-screen steering, gas and brake buttons.

**Race flow.** You start mid-pack. The field paces two-wide behind the pace car
(the game drives your car in formation). When the pace car peels off onto pit
road, the leaders take the green flag at the line and the car is yours. The
white flag marks the final lap; results show after the checkered flag.

**Driving tips.** At Daytona-style tracks you run flat out; lifting is for
avoiding wrecks. Tuck in behind another car (the blue DRAFT meter fills) and
you gain speed from the slipstream; a car right behind you pushes you along
too. Pull out of line to use that extra speed for a pass, but check the yellow
spotter bars at the screen edges before moving over. Running close behind a
car takes air off your front end, so the car pushes up the track ("tight");
a car on your bumper makes you loose.

**Assists** (garage screen): *Full* holds your lane (tap left or right to
change lanes), *Light* (default) follows the banking and damps slides, *Off* is
raw steering with no traction or braking help.

**Graphics** (garage screen): *2K Ultra* renders a drawing buffer of at least
2560×1440 with ambient occlusion, bloom and 4096-texel shadows; *High* uses the
display's pixel ratio; *Fast* is for integrated GPUs. The game steps down
automatically if the frame rate stays low.

## What is simulated

- **Vehicle dynamics** (`src/sim/vehicle.js`): a two-axle model on the banked
  surface with a combined-slip tyre curve and relaxation length, load from
  gravity, the turn's vertical curvature and downforce, longitudinal load
  transfer, a five-speed gearbox with a 9,000 rpm V8, aerodynamic drag,
  drafting, push and dirty air. Single-car laps run about 48 s (~185 mph);
  drafting lines reach ~195 mph.
- **AI** (`src/sim/drivers.js`): lane choice, drafting trains, slingshot
  passes with a spotter check, blocking, time-to-collision braking and spin
  recovery, all driving the same physics as the player.
- **Contact** (`src/sim/collide.js`): oriented-box collisions between cars
  with impulses, friction and yaw, and SAFER-barrier wall hits.

## How the cars are made

`src/car/shape.js` describes each body (VORTEX SS, ARROWHEAD GT, KESTREL XR —
fictional makes styled after Camaro, Mustang and Camry Next Gen cars) as a
signed-distance function built from side profile, nose and tail profiles, plan
shape with tumblehome, greenhouse and wheel wells. `src/car/mesher.js` meshes
it with surface nets (three levels of detail), and `src/car/paint.js` paints
every livery on the GPU: the fragment shader evaluates the paint scheme at each
texel's 3D position, stamps projected decals (numbers, sponsors, contingency
stickers, headlights, grilles), adds panel seams, hood pins, louvers, window
frit and race grime, and outputs albedo, roughness/metalness and normal maps.
All sponsors, drivers and brands are fictional.

## Use your own car models (for example from Sketchfab)

1. Download a car as **glTF Binary (`.glb`)**, and check that its license
   allows the use you have in mind (many Sketchfab models are CC BY and need
   credit to the author).
2. Put the file in `models/` and list it in `models/manifest.json`:

   ```json
   {
     "cars": [
       { "file": "my-nascar.glb", "number": "43" },
       { "file": "chevy-ss.glb", "number": "3", "rotateY": 90, "flip": false, "scale": 1 }
     ]
   }
   ```

   `number` picks which car it replaces. The model is scaled to the Next Gen
   length (4.93 m) and set on the ground. If it faces the wrong way, set
   `rotateY` (degrees) or `flip: true`. Nodes named like `wheel`, `tire` or
   `rim` spin and steer.
3. Run `npm run build`. Models are embedded into the single HTML file (up to
   11 MB in total).

## Build

```sh
npm install
npm run build      # writes dist/thunder-speedway.html
npm run dev        # rebuilds on every change in src/ or models/
```

The build bundles Three.js, the game and the fonts (SIL Open Font License,
from Fontsource) with esbuild into one classic script, so the page also works
from `file://` and under a strict Content-Security-Policy.

URL options for testing: `?q=ultra|high|performance` picks a graphics preset,
`?ppm=128` lowers the livery texture resolution.
