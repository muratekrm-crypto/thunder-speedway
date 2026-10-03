# Tests

- `node tests/sim-race.mjs [laps] [rookie|pro|legend] [seed]` — AI-only race; healthy runs show 0–2 spins, 0 big contacts and several lead changes.
- `node tests/sim-bot.mjs [full|light|off] [lane d] [seconds]` — the player car driven by a keyboard-tapping bot; it should hold its lane (max deviation under ~2 m) without spinning.
- `node tests/mesh-bench.mjs` — meshing time and size for the three bodies.
