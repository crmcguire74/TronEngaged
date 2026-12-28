# TRON ENGAGED

A modern 3D Tron experience: web, VR, immersive gaming. Two arcade games in one browser build, playable on desktop
and in VR (WebXR):

- **Disc Arena** — first-person and chase-camera disc duels on suspended platforms: ricochets, shield/parry, platform hops, breakable
  decks, rivals that re-arm through three weapons, bosses.
- **Light Cycles — Combat** — classic 90° turns and permanent hardlight walls.
- **Light Cycles — Racing** — fluid steering, drifting, boost and checkpoints over hills, through bores, across
  suspension spans and down tower canyons; seven race formats and an air interceptor.

**288 campaign tiers** across Disc Arena (144) and Light Cycles (72 combat arenas and 72 races). Combat and Racing share their tier records with the alternating Cycle Campaign. Endless still opens after the original 42 Disc tiers or the original 21 events in each cycle discipline. Existing saves keep their progress.

### The outer regions (tiers 85-120)

Six new regions run through both ladders: Ember Foundry, Glacier, the Abyss, Helios Array, Crimson Dominion and Event
Horizon. Each has its own sky, skyline and palette, and each Disc region ends in a boss.

- **Disc weapons and rivals.** Bombard lobs shells that mark their landing and leave fire. Weaver throws tethers to jump
  or cut. Hive launches three seekers. Flicker blinks between decks. Bastion shields its allies. The bosses are the
  Marshal, the Loom, the Mirage, the Chorus, the Keystone and Helion.
- **Focus** (Disc tier 43 up): parries, close dodges and hits fill a meter. Recall with every disc in hand spends it to
  slow the room for three seconds. **Nova** (Disc 90) makes a parry clear the air around you. **Overdrive** (Disc 108)
  fills Focus faster.
- **Arenas**: a pendulum blade that sweeps your decks, and rival decks that ride a carousel.
- **Racing**: jumps over breaks in the road, drop-out panels, freighters with a tail ramp, three tunnel linings and more
  bridge spans. Jumps are also cut into earlier circuits.
- **Combat**: paired gates, a grid pulse that erases every wall, and hunting mines.
- **Falling towers** (disc venue): hit a black tower behind the rivals with a disc and it drops across their deck. The one
  on your side falls too, along a marked red strip with a countdown.
- **Light staff moves**: strike combo, thrust through shields, spin out of a dodge, ground slam out of a jump, and a throw
  that returns. **Storm coil** is a weapon drop whose lightning jumps between rivals.
- **Collapsing streets** can be beaten: run for the blue line, or step back behind the gate and wait for the bridge.
- **Freight trains**: a marked line across some arenas that cuts every light wall in its way, and level crossings on some
  circuits with a live countdown. **Leap** is a power that jumps a light wall.
- **Disc alarm** on cycles: rivals call a throw 0.85 s early, with a directional sound, haptics and a red overhead map.
- **Machines**: Halberd and Solstice, built by `node scripts/build-machines.mjs`.

### The far regions (tiers 121-144)

Four more regions close both ladders: Monsoon Grid, Data Canopy, the Chronoworks and the Midnight Carnival. Their Disc
bosses are Undertide, Verdance, Meridian and the Ringmaster. The Chronos and Carousel cycles join the grid here.

- **Every venue is alive** (`src/engine/wonders.ts`): each of the eighteen has its own large moving scenery and weather,
  from freight serpents and molten falls to fireworks and a black hole. Stands, boundary walls, road galleries and bridge
  spans change style with the venue too (`grandstand.ts`, `architecture.ts`, `cycles/structures.ts`).
- **Rivals act** (`src/engine/acting.ts`): riders and disc fighters glance at you, look back when they lead, and taunt with
  eight gestures. The poses are laid over whatever the body is doing, so they need no animation files.
- **Coachwork** (`src/engine/finish.ts`): shut lines, satin panels and a travelling light on every machine, drawn in the
  machine's own shader at no extra draw call.

The simulation for all of this lives in `src/games/discs/ordnance.ts`, `src/games/discs/monoliths.ts`, `src/games/discs/melee.ts`,
`src/games/cycles/gridHazards.ts`, `src/games/cycles/freight.ts` and `src/games/cycles/obstacles.ts`. The desktop image has a final colour grade (`src/engine/engine.ts`). That pass must
not swap the composer's buffers; the comment there says why. VR skips the whole post chain.

Settings, **Reset progress** (second in the list, also from the pause menu) starts Disc Arena, all Cycles, Combat or Racing again, or clears everything.

### Track shapes, moving floors and street fights

- **Eleven race layouts** (`src/games/cycles/layouts.ts`): figure eight, triple knot, switchback climb, hex streets, twin
  dragway, corkscrew, serpent, helix, cliff, terraces and the original circuit. Several cross over themselves on flyovers.
- **Race events**: crosswinds that call their side first (`gusts`), and a checkpoint clock that each gate refills (`rush`).
- **Seven combat floors** (`src/games/cycles/floors.ts`): open, cross, avenues, keep, pinwheel, colonnade, and one whose walls
  sink and rise on a warning. In a **bounty** event one gold courier carries the core: derez it and the event is won.
- **Disc venues**: a zero-gravity station (`orbit`) and a furnace with firing lanes (`foundry`), in `turbulence.ts`.
- **Train beams** say what to do: striped low beams to jump, pairs to jump twice, and half gates to step or hop round, each
  with arrows on the beam, a countdown and its own horn.
- **No lost presses**: a throw, jump, hop or dodge pressed during a stagger, jam or wind-up is kept and runs when it is legal.
  Holding throw with every disc out calls them home.
- **Street rivals fight back**: they close in, wind up a visible strike and can be parried. The staff teaches its moves in
  order. Weapon drops add the **Meteor Maul** and the **Vortex**.
- **Cockpits**: a shared display housing, switch panel and stitched pad (`cluster` in `cockpitKit.ts`), carbon and lacquer
  shaders, and four instrument layouts (`src/ui/instruments.ts`) chosen by machine.

### Launch and combat upgrades

The concourse opens directly to campaign selection. Cyan marks Disc Arena and ember marks Light Cycles. Each card tracks clears across its campaign. Loading shows the event and asset progress on desktop and in WebXR. The browser's reduced motion preference disables the new entrance animations.

- **Moving gates** start at Cycle tier 3 on Standard and above. The green opening restores up to 40% boost and takes two seconds off disc cooldown. Cross the narrower gold strip for full boost. On armed courses the strip also grants one Disc Guard. It absorbs the next disc automatically. Guards do not stack or protect against walls.
- **Wardens** join paired strikes on Siege tiers from Disc 61. The gold crown marks the second drone. Hit it before impact to stagger active rivals for 1.6 seconds and arm a rail shot. Its strike covers a wider circle on Standard and above. Apprentice keeps the normal paired blast radius.
- **Cycle discs** use a segmented model in the controller hand and a single instanced batch in flight. Race projectiles follow fractional track positions. Static hazards keep their original transforms across frames.

For a headset check, launch Disc 61, then try Power Grid and Fractured Skyway in cockpit view. Check that the loading panel stays in place when looking around, the held disc follows the dominant hand, and contact with the gold strip gives one pulse and a guard notification. Compare frame times on the same hardware, refresh rate, course and quality setting.

### Meridian Vault and new challenges

- **Meridian Vault** opens on Disc tier 3. Twelve ricochet walls enclose suspended decks above a 23 m drop. Try tier 22 for the rising red fins and the shield-draining Siphon. Parry its throw to stun it.
- **Siege** starts on Disc tier 8. Move out of a red circle, jump at impact, or destroy the drone to steal a rail shot. The shot cuts through shields, breakable barriers and aligned rivals. Elite salvos target the escape route with a second strike.
- **Echo** charges after two hits and guides a single amplified disc at an exposed rival. A deliberate bank keeps the charge. Only a Split pickup adds two side shards to a player throw.
- **Slalom** starts on Cycle tier 4. Thread three cyan arches in a row for four seconds of free boost. Each arch counts once per lap. **Breach** starts on Cycle tier 17. Keep the orange pillars as cover or spend a disc to break one and refill boost.

### Campaign progression

- Every third combo hit in Disc Arena from tier 2 gives you four seconds to throw an amplified disc. From tier 9, frequent shielding makes rivals more likely to bank their shots.
- In cycle combat from tier 3, turn within two metres of a wall twice in ten seconds to earn a phase charge if your power slot is empty. Survival events end when you beat the timer or clear the field.
- Clean race sectors shorten cooldowns. In Vault events, boost through a gold gate above 65 km/h to jump over walls, hazards and storm cells for 1.4 seconds. Keep steering through the landing.
- Elite events start at tier 43. Earn Counterflow at Disc 48, Rebound at Disc 60 and the Capacitor at Cycle 49. These passive upgrades activate automatically in their respective elite events. Earlier missions offer selected abilities as previews. New equipment includes two suit finishes, two trails and three unlockable racing machines.
- Tier Select offers Shuffle after your first clear. It draws from completed events on that track. Endless randomizes encounters from a reproducible seed.

For local QA, use `?play=discs:48` for the Glass Regent, `?play=cycles:45` for survival and `?play=cycles:44` for the first elite vault race. Direct play uses the active save, so use a separate browser profile for testing.

Every authored tier has three-star mastery: the clear, plus two skill goals that point at what the mode rewards
(Disc Arena: take little damage, play ricochets and parries; Combat: trap rivals on your wall, ride close calls; Racing:
win or ride clean, and take a rival down or keep off the rails). Goals show on the briefing, results and tier select.

Disc tiers rotate three fight-changing systems through the ladder: **Rally** (clean exchanges make your throws faster
and harder until you take a hit), **Power nodes** (Split, Pierce and Mend on your other decks) and **Core breach** (a
shielded core behind the rival line whose turning gap is a second way to win). Some tiers drop the decks altogether:
**Open Grid** arenas are one floor shared with the rivals and full of solid cover, a hunt to be the last one standing
(tiers 9, 13, 18, 24 and 37-42). Racing has **digital towns** (street circuits traced round city blocks, right-angle
junctions, towers both sides) and Combat has **two-level arenas** (a raised deck down each side, ridden on or under,
reached by ramps). Plain disc duels rotate through **moving venues** (the roof of an express train, a falling cargo lift),
decks crack before they drop, falls are ridden down in view, **weapon drops** and **light staffs** change how you fight, and
street routes run through seven different districts. Cycle events open with every rider
igniting their machine out of a light baton; in a headset it forms around your own hands when you squeeze.

> Built from `TronPRD.pdf`. This is a personal, non-commercial fan build: it uses the Tron name and the supplied Tron
> models as its hero art. Third-party models and audio, and the licence each one carries, are listed in `CREDITS.md`;
> anything whose licence does not allow redistribution in a build is held in `assets/` and never shipped.

## Where it runs

Production is the Netlify site `tronengaged`, served at **https://tronengaged.paguire.com** (the original
`tronengaged.netlify.app` redirects there once that domain is set primary). `main` is what deploys.

The build sets `base: './'` in `vite.config.ts`, so every asset URL is relative and the game runs from any host or
subpath without a rebuild. Cache headers are in `netlify.toml`.

> Progress is held in IndexedDB under the database `tron-engaged`, which the browser keys to the **origin**. Moving
> the game to a different hostname therefore starts every player from tier 1, and nothing client-side can carry a
> save across origins. Pick one canonical URL and redirect the other to it rather than leaving two live, or players
> end up with two separate save files depending on which link they followed.

## Run

```bash
npm install
npm run dev        # http://localhost:5188
npm test           # unit tests + bot playtests of every authored tier
npm run build      # typecheck + production build into dist/
npm run preview    # serve dist/ on :5189
```

VR needs a secure context. For a headset on your LAN:

```bash
HTTPS=1 npm run dev
```

Then open `https://<your-machine-ip>:5188` in the headset browser, accept the self-signed certificate, and choose
**Enter VR** on the menu.

## Controls

| | Keyboard / mouse | Gamepad | VR |
|---|---|---|---|
| Disc: move / aim | WASD / mouse | left / right stick | left stick / throwing hand |
| Disc: throw | hold + release LMB | hold + release RT | close the throwing hand (trigger or grip), swing or point, then open it |
| Disc: shield, parry | RMB (raise late to parry) | LT | other hand's trigger or grip; the shield sits on that forearm and blocks where it faces |
| Disc: jump / hop / dodge / recall | Space (+dir) / Shift / R | A / B / RB | A or X (or right stick up) / B / close the empty throwing hand |
| Cycles with discs equipped | Q | Y | Tap left Y (right B with left-handed controls), or grip over the throwing shoulder and release |
| Combat: turn | A D or ← → | stick flick, d-pad | flick either stick |
| Combat: faster / slower / super speed / ability | W / S / Shift / E | RT / LT / A / B | any trigger or grip / left stick back / A / X |
| Race: steer / throttle / brake (drift) | A D / W / S | stick / RT / LT | either stick / any trigger or grip / left stick back |
| Camera view / menu | C / Esc | RB / Start | B (right hand) / hold left Y |

Keys are remappable under **Settings → Controls**. Comfort options (snap turn, seated, vignette) are under **Settings**.

In VR:

- **Left-handed controls** (top of Settings) mirror everything: throwing and shield hands, which stick moves and which
  turns, and the face buttons. On-screen instructions follow the setting.
- **How to play** is on every tier's briefing and in the pause menu: the goal, how the tier is won and lost, the controls
  for the device in your hands, and what that tier's modifiers mean.
- The **overhead map** can sit left, right, far left, far right or top, or be hidden (Settings, or the pause menu while
  riding). The same setting moves the desktop map.
- Each cycle event opens with ignition: you are already in the seat with a light baton in your throwing hand. Squeeze
  (or wait for the count) and the machine and cockpit build outward from your hand; the drives fire on "Begin".
- Cycles are ridden from the cockpit, with the rider's gloves on the bars and an overhead map hanging to the left. B on
  the right hand switches between cockpit and chase view; right stick up / down trims the seat height (remembered).
- In every race against other riders, X lays a light wall behind you for about two seconds. Rivals that ride into your
  wall are destroyed; riding into one breaks you up into light, and you are rebuilt on
  the road behind the pack a few seconds later. From the fourth tier, machines trade real momentum on
  contact: a side-on hit from the faster rider shoves the slower one bodily across the road, and a rival shoved into a
  rail is thrown off it.
- **Every cycle has its own cockpit** (`src/games/cycles/cockpitKit.ts`): bodywork, screen or canopy, front wheel, dials and
  console follow the machine you ride. The Blade keeps the sculpted one. Bars, hands and display are shared.
- A rival's disc in a race always costs you speed and throws you some of the time, never twice running.
- **Announcer lines** live in `src/app/lines.ts`, in sets by cause, dealt so none repeats until its set has run out.
- **Thrown off the cycle** you land on foot, in first or third person, and run back to it: look around, sprint, and roll
  over bikes (`src/games/cycles/onFoot.ts`). In Combat only a rival's disc does this: any wall derezzes you at once.
- **Things fall apart** (`breakup.ts`, `breakupView.ts`, `gridBreakView.ts`). Sprint races (`breakaway`: 4, 26, 48, 62, 88,
  104) lose the road behind the field: it hangs back while you keep your speed and catches you when you do not. `crumble`
  circuits (8, 14, 20, 28, 38, 44, 58, 70, 78, 94, 110) have amber-outlined half-road slabs that shake, drop and stay gone.
  Arenas with `shrink` or `collapse` lose real floor tiles into a well, at the edge and in pits. Missing the road is a fall you
  see. Each effect is one draw, moved in the vertex shader.
- A **gunship** strafes many race tiers (`gunship.ts`, from race tier 4). It marks the lanes first; one lane is always clean.
- From tier 32 an **air interceptor** shadows whoever is leading and drops a hardlight barrier across part of the lane
  ahead of it. There is always a way past; the HUD says which side.
- In Disc Arena, look at another platform (it lights up) and press A to hop to it. Where you look wins over the stick, a press
  mid-jump still counts, and a refused hop says why.
- A is a timed surge of super speed, drawn from the boost reserve. Thumbstick clicks are not used for anything.
- The menu opens only when left Y is held for 0.4 s, so a brushed button never interrupts a run. It gives **Quit to
  main menu** and shows live stick readings at the foot of the panel.
- A disc throw follows the hand's swing when there is one and the hand's pointing direction when there is not, and is
  steered onto a rival only if it already passes close to one.

Voice, crowd, effects and music loops are recorded clips in `assets/audio/` layered over the runtime synthesiser, which
remains the fallback. Sources and licences are in `CREDITS.md`.

## Generated art

These models are built by Blender scripts (shared helpers in `scripts/blender/kit.py`) and exported to GLB:

| Script | Output in `assets/generated/` |
|---|---|
| `build_cockpit_v5.py` | `cockpit-v5.glb` — the Blade's cockpit, and the bars, hands and display every cycle shares: a low cowl that narrows to a blade and runs through a hubless front ring, prone grips on struts, swept side fairings, a compact holo display between two gauges, and a rear ring and tail. About 15k triangles, no glass or clear-coat, built for a headset |
| `build_cockpit_v4.py` | `cockpit-v4.glb` — the previous cockpit: a wrap-around binnacle swept on an arc about the rider, a four-layer instrument stack, raked A-pillars, hex vents, a floor pan with pedal plates, and a yoke on one swept crossbar |
| `build_cockpit.py`, `build_cockpit_v2.py`, `build_cockpit_v3.py` | earlier cockpits, kept as fallbacks |
| `build_hauler.py` | `hauler.glb` — the Overwatch Hauler that stands over the Outlands events |
| `build_arena_kit.py` | `arena-stand.glb`, `arena-pylon.glb` — the stadium around the cycle grid |
| `build_start_gantry.py` | `start-gantry.glb` — race start and finish: raked blade pylons and a wedge beam carrying twelve start lamps, which run red through the countdown and flash green on GO. About 1.6k triangles, scaled to each track's width |
| `build_cycle_monolith.py` | `cycle-monolith.glb` — "Monolith": one enclosed shell over both wheels, lit rings set into each flank and a long flank strip, rider low on top. A rival machine and a player unlock. About 16k triangles, 6k in its distance copy |
| `build_sentry.py` | `sentry.glb` — the race hazard: a hovering track sentry with a red waist ring, swept fins and a scan lens. About 1k triangles |
| `build_cycles.py` | `cycle-bulwark.glb` — ring-wheel rival cycle (`cycle-lancer.glb` is also built but no longer shipped) |

The scripts run either inside Blender or against the `bpy` module, which is the quicker path in CI:

```bash
pip install bpy
python3 scripts/blender/build_cockpit_v4.py -- assets/generated
# or
/Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/blender/build_cycles.py -- "$PWD/assets/generated"
```

(`build_cockpit.py` takes the output file path instead of the folder.)

`cockpit-console.glb` (the dash, display, bars and the rider's hands) and `cycle-wraith.glb` are not scripted:
they were generated with an image-to-3D / text-to-3D service. The console is fitted over the scripted bodywork in
`CycleView.firstPerson`, with the live instrument readout placed on its display glass. The second, `cycle-wraith.glb`,
is not scripted either: it was generated from a written description with a text-to-3D service and is
fitted (scale, facing, per-rider light colour) in `src/games/cycles/view.ts`.

Run `npm run assets:sync` afterwards to copy it into `public/game-assets/`. Sync also runs `scripts/build-lods.mjs`
(`npm run assets:lod` on its own), which writes `*.lod.glb` low-detail copies of the rival machines and riders
(geometry only: at runtime they borrow the full model's materials and clips) and simplifies the disc pedestal from
its source in `assets/`.

Voice, effects, ambience and 360° backdrops the build is ready for but does not yet have are listed with their
generation prompts and durations in `assets/PRODUCTION-BRIEF.md`. Each one drops in by file name with no code change.

The city backdrops are JPEG conversions of four of the supplied panoramic renders (`assets/generated/panoramas/`).
The sky dome maps each one as a band around the horizon, mirrored across the back half so it wraps without a seam.
The VR hands are the supplied rigged glove model, posed in code (`src/engine/hands.ts`).

## Performance budget (VR)

A standalone headset draws every frame twice. What keeps it inside budget, and where each lever lives:

- Eye buffer at the runtime default on Medium (`setFramebufferScaleFactor`, `src/engine/xr.ts`), 72 Hz lock, and a
  frame-time governor in `App.govern` that pulls LOD distances in and thins particles when frames run long, then
  eases back. Foveation is fixed for the session, off with Stable stereo on: stepping it broke up neon edges mid-race.
- The headset has no bloom, so it uses its own tone curve (`src/engine/neonTone.ts`): saturated light keeps its hue instead of
  clipping to white. It adds no pass and no draw calls. Discs carry their own rim spill for the same reason (`discModel.ts`).
- Nothing is uploaded while an eye is being drawn. three sends a texture at its first draw, which is always in the left
  eye's pass, so bones, dash and dials used to cut that pass up (32 uploads a frame on Cycle tier 6, none in the right
  eye). `TextureUploads` (`src/engine/uploads.ts`) sends them all before the first eye, and new scenes while loading.
- Distance LODs for rival machines (30 m) and riders in `CycleView.pose`, scaled by `engine.lodScale`: a rival rider
  uses a 16-19k triangle copy up close, a 6-7k copy past 15 m (`*.lod2.glb`), and drops out past 42 m.
- Draw calls: `scripts/build-lods.mjs` merges every static part that shares a material (Moto 54 draws to 4, the
  Recognizer 50 to 2). Animated parts stay separate on full-detail machines; the LOD copies are frozen in their driving
  pose and fully merged, so a distant rival costs one draw per material (8-9) instead of 21-25.
- Static set pieces (bridge spans, city canyons, race gates, combat ramps, arrows, decks and lane posts) are merged
  into one draw per material at load by `mergeStatic` (`src/engine/merge.ts`). Race tier 20 went from 270 draws to
  184, combat tier 35 from 296 to 221.
- Skinned meshes are frustum-culled with padded rest-pose bounds (`cullSkinned` in `src/engine/assets.ts`).
- Shaders are prewarmed at load (`App.prewarm`) and the loading screen waits for them, so they don't compile mid-race.
  The light count is part of every shader: `revealForCompile` keeps hidden lights out, or the wrong set gets built.
- In a headset, rivals go to their light copies at about half the distance (`XR_NEAR`), the faint fill light is folded
  into the sky light, and the paint drops its metal flake.
- Canvas screens cost a redraw and an upload each time: the dash runs at 6 Hz, the map at 8, and the two dials take
  turns (`DASH_XR`, `RADAR_XR`, `GAUGE_XR`).
- Ambient sky traffic and beacons (`src/engine/ambient.ts`) are one instanced draw each, animated on the GPU.

The rider's seat (`src/engine/seat.ts`) is measured again on mounting, when the headset moves its origin, and when a
system dialog closes; a rider who settles to one side is followed slowly. Only `local-floor` is requested: adding
`bounded-floor` makes the session a room-scale one. A system dialog pauses the run.

To measure: build, `npx vite preview --port 5189`, then load `?play=race:20&nosplash&qa` in Playwright, call
`__GAME__.debugAdvance(7)` and read `__GAME__.engine.info()` (triangles and draw calls for the last frame).

## Layout

```
assets/                 source art (never modified) + manifests/assets.json inventory
public/game-assets/     runtime copies, written by `npm run assets:sync`
src/
  app/                  bootstrap, state machine, screens, session base
  engine/               renderer + post, assets, audio synth, VFX, environments, WebXR
  input/                keyboard / mouse / gamepad → normalised actions
  games/discs/          arena builder, simulation, AI, archetypes, view
  games/cycles/         combat sim + AI, track generator (terrain, banking, built sections), scenery, race sim, views
  progression/          tier data, sim builders, endless director, scoring, unlocks
  persistence/          IndexedDB save with localStorage mirror
  scenes/               splash cinematic, menu backdrop
  ui/                   HUD, menus (DOM) and in-VR canvas panels
  tests/                Vitest suites and scripted bot players
```

Simulations are pure TypeScript with a fixed 120 Hz step and a seeded RNG; views, audio and HUD only consume their
events. Desktop and VR share the same simulation, scoring and progression.

## QA hooks

- `?play=discs:8`, `?play=combat:5`, `?play=race:6` — jump straight into a tier (tracks: `discs`, `cycles`, `combat`, `race`).
- `?nosplash` — skip the intro. `?qa` — do not auto-pause when the tab is hidden.
- `window.__GAME__.debugAdvance(seconds)` steps the frame loop synchronously; `__GAME__.qaActions = {…}` injects actions.
- `dev/hands.html?m=free` and `?m=cockpit` preview the VR gloves (free, and on the bar grips) without a headset.
- `dev/viewer.html?f=<path under game-assets>&v=front|side|top` inspects any GLB.

## Known gaps

- VR is developed without a headset on this machine and checked on desktop with bloom off; each round is then tested
  on the owner's headset. Changes since the last headset session are unverified on hardware.
- Several supplied models are held back and not shipped; `CREDITS.md` lists each one with its author, licence and reason.
- Not implemented: Modern (curved-trail) combat ruleset, online leaderboards, multiplayer, gamepad button remapping,
  touch controls, Playwright end-to-end tests.
