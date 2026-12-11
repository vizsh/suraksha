# Architecture

SuRaksha Mesh is one Vite + React single-page app with seven routes ("surfaces") that all read the same live world. There is no required backend: the only server code is an optional Vercel Function that shares events between devices.

```mermaid
flowchart TB
  subgraph Browser["Every browser tab"]
    CLK[Shared clock<br/>world/clock.ts]
    SCN[Scenario<br/>world/scenario.ts]
    EVT[Event store<br/>sync/events.ts]
    ENG[Engine<br/>engine/*]
    STO[Live store<br/>world/store.ts]
    UI[Surfaces and 3D<br/>surfaces/* three/* product/*]
    SEN[Sensing<br/>sense/*]
    CLK --> SCN --> STO
    EVT --> STO
    ENG --> STO
    STO --> UI
    SEN --> EVT
    UI --> EVT
  end
  BC{{BroadcastChannel<br/>same machine}}
  API[(api/events.ts<br/>Upstash Redis)]
  EVT <--> BC
  EVT <--> API
  CLK <--> BC
  CLK <--> API
```

## The shared clock

`world/clock.ts` defines engine time as `Date.now() - offset`. The scenario is a 48-second loop indexed by `engineTime mod 48 s`. Because every device uses its own wall clock, a phone, a laptop and a projector opened independently are already in step, with no server and no pairing.

- **Director** (`/director`) can pause, seek and resync. Clock state is broadcast to other tabs (BroadcastChannel) and, when configured, to other devices through `/api/events`.
- **Local override**: the landing page drives the scenario with scroll. `setOverride(t)` affects only that tab and is never broadcast.
- **Moment links**: `?scenario=…&t=…&pause=1` on any route is read once on load (`applyLink`), applied as a clock change and removed from the address bar; `momentLink()` builds one for the current second. A link with only `scenario` switches scenario and keeps the shared time (the dash's phone-pairing QR uses this).
- **Stamps**: a newer stamp wins between tabs and devices. Local actions (pause, play, seek, scenario, links) stamp after the current state (`nextStamp`), so a clock stamped ahead of this device cannot lock the controls.

## The world

| Module | Role |
|---|---|
| `world/corridor.ts` | Loads `public/data/corridor.json` (OSM in local metres), `Path` with `at()` and `project()`, risk field and isolines (d3-contour) |
| `world/scenario.ts` | Builds the world: chains JVLR into a route, ego and scout speed profiles, scripted sensor reports and manoeuvres, predicted risk zones, `sampleAgents(t)` |
| `world/traffic.ts` | Signals and background traffic, simulated once per world: car-following (IDM), stops at red, lane changes round obstacles, yielding to people and animals, making way for faster cars. `scenario.ts` turns the scenario's bus, cones, stalled cars, cattle, crossings and closed lanes into obstacles, then re-seeds any car that would still touch something (`trafficConflicts`) |
| `world/store.ts` | Every tick (6 Hz): current loop's scripted observations + user events → implicit obstacles → `fuse()` → views projected onto the route → driver feed |

The scenario does **not** script threat states. It scripts what each sensor reports and when; the engine decides what is noticed, confirmed or resolved. User events (phone reports, shakes, operator actions, fatigue alerts) enter the same pipeline.

## Rendering

| Canvas | Used by | Notes |
|---|---|---|
| `StoryCanvas` | Landing | Camera on a Catmull-Rom path driven by scroll; near plane follows altitude |
| `HeroCanvas`, `TwinCanvas` | Showcase, `/twin` | HDRI sky, raking sun with shadows, N8AO, AgX; camera presets with `CameraControls` |
| `BevCanvas` | Ops console | Orthographic, follows the ego car, satellite under lane paint |
| `DriverCanvas` | Cockpit, in-dash see-through | Night HDRI, headlight spot, bloom on emissive lights |

`three/CityScene.tsx` composes the scene: satellite ground (or Google tiles), textured roads and kerbs, facade-shaded buildings, trees, lamps, procedural vehicles (`realism/vehicles.ts`: hatchback, sedan and SUV built from side profiles, plus bus, auto, bike and cattle; instanced per part), animated pedestrians, barricade set, pothole, risk terraces, sensor fans, V2V message arcs, and survey benchmarks for every threat.

The in-dash lane view (`product/LaneView.tsx`) is its own small scene in a `Frame`: a road drawn by one shader (asphalt, lane paint, the advised lane with chevrons, the stopping envelope and hazard zones), the same instanced `Fleet` with a clear-coat paint, walkers, the barricade and hazards, and a camera that follows your car. Labels are plain DOM placed over the canvas from projected positions each frame.

Each canvas renders only while on screen (IntersectionObserver), so several live views can share a page.

**How it works** (`/twin`) is a narrated walkthrough played over the same twin. `world/howItWorks.ts` computes the story's facts by running the scripted reports through the engine, the relevance filter and the on-device gate; `world/demoScript.ts` turns them into narration; `world/demo.ts` directs it (it moves the shared clock only with pause, seek and play, and speaks through `sense/narrator.ts`); `three/demoCamera.ts` places the tower and the cloud stack and flies the camera; `three/Demo3D.tsx` draws the x-ray car, its sensors, the reports in flight and the cloud; `surfaces/Demo.tsx` is the overlay. See [HOW_IT_WORKS](HOW_IT_WORKS.md).

## Sync

`sync/events.ts` keeps observations, manoeuvres, work orders and photo thumbnails:

1. persisted in `localStorage`
2. mirrored to other tabs with BroadcastChannel
3. when `/api/events` answers `{ configured: true }`, polled every 2 s while the page is visible and posted on every change

Events made while the device is offline go to an **outbox** in `localStorage` and are sent when the browser fires `online` or the next poll succeeds; the phone app shows how many are waiting.

**Voice:** `sense/voice.ts` holds the one voice switch, saved in `localStorage` and followed across tabs. Turning it off cancels speech in progress, and a sentence already queued checks the switch as it starts.

**Offline shell:** `public/sw.js` (registered only in production) serves pages network-first with a cached fallback, built code and assets cache-first, and the corridor data stale-while-revalidate. With `public/manifest.webmanifest`, `/app` installs to the home screen.

`api/events.ts` stores an append-only list (last 500, 3-day TTL) and the clock in Upstash Redis via its REST pipeline. Without credentials it returns `configured: false` and the app stays per-browser.

## Routes

| Route | File | Purpose |
|---|---|---|
| `/` | `pages/Landing.tsx` | Scroll story, Fusion Lab, product sections |
| `/twin` | `surfaces/Twin.tsx` | Full-screen city twin |
| `/ops` | `surfaces/Ops.tsx` | City operations console |
| `/drive` | `surfaces/Drive.tsx` | Cockpit HUD, voice, driver monitoring |
| `/car` | `surfaces/CarScreen.tsx` | 1920 × 720 in-dash screen: 3D map, 3D lane view, cluster |
| `/app` | `surfaces/PhoneApp.tsx` | Driver and citizen phone app |
| `/director` | `surfaces/Director.tsx` | Demo control |
| `/dashcam` | `surfaces/Dashcam.tsx` | Dashcam AI on the camera, a video or a photo; in dev, the files in `app/test-videos` (served at `/__test-videos/` by `vite.config.ts`) |

All routes are lazy-loaded; the 3D chunk (~520 kB gzipped) loads only when needed.
