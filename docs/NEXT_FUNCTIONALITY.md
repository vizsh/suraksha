# Prototype plan: common sense, real functionality, and the in-dash screen

Written 2026-12-08. Scope: the prototype only. Nothing here is about deploying a product; the goal is that everything a judge sees behaves believably, and that every button they touch does something real (it feeds the actual fusion engine and every other screen sees it).

## 1. Common-sense realism

### Fixed (commit 70532a5)

Measured first: a check of every vehicle against everything else, every 0.1 s, across the five scenarios, found hundreds of overlaps.

| Problem seen | Cause | Fix |
|---|---|---|
| Cars drove through the stopped bus, the barricade cones, stalled and crashed cars | Background cars only reacted to cars in their own lane | Everything on the road is now an obstacle the traffic sees: bus, cones, stalled and crashed cars, open manhole, cattle, crossing people, the wrong-way rider |
| People walked through moving cars | Cars ignored pedestrians | Cars look 2.5 s ahead at where a person will be and stop before the crossing line |
| Cars stuck in place or squeezing past blockages | Cars could never change lane | Real lane changes round anything that stays, checking the next lane and the speed of cars coming up behind; back to their lane after passing |
| Cars rear-ended by your car or the car ahead | Scripted cars never yield, and traffic ahead of them didn't know | Slower cars move over for a faster car approaching from behind, as Mumbai traffic does |
| Car ahead on the wrong side (school run) | It drove on the centre line the whole time | Keeps left; pulls out only to pass the double-parked van and the school bus |
| Car ahead drove through the crash | It stayed in the crashed lane | Keeps to lane 1; the wrecks are towed when police clear the lane at 39 s |
| Anything left over | | After simulating, any car that would still touch something is moved and re-simulated |
| Cars slid sideways | Heading ignored lane changes | Cars and your car point where they are going while changing lane |

New tests keep it this way (95 passing).

### Still worth fixing (small, visible)

Indicators, the loop-restart fade and slowing for breakers and water are done: see [pass 2](#6-visual-and-interactivity-pass-2).

| Issue | Fix | Effort |
|---|---|---|
| People at bus stops and on footpaths never react to traffic | Waiting people step back when a bus pulls in; walkers pause at kerbs before crossing side streets | 2–3 h |
| No cross-street traffic at junctions | A few cars on the cross street that go only on their green | 3–4 h |
| Two-wheelers ride exactly in lane centres | Filter bikes between lanes and to the kerb at queues, as they do in Mumbai | 2 h |
| Horns and engine sound absent | Short horn when a car brakes hard behind the ego; quiet traffic bed in the cockpit | 1–2 h |

## 2. Real functionality inside the prototype

Each item works for real in the demo: it creates observations the engine fuses, and every screen updates through the existing sync.

| Feature | What is real |
|---|---|
| One-tap reports from the dash | A real observation at your car's position and lane; fused with everything else; appears on the twin, phone and ops screens |
| "Still there" / "Not there" on an alert | Positive or negative evidence; you watch confidence rise or the hazard clear |
| Voice alerts | Web Speech: each new warning spoken once, chime panned to the hazard's side |
| Stopping-distance envelope | The same formula the engine uses to decide "critical", drawn on the road |
| Network feed | The actual messages the engine fused, newest first, with source and age |
| Drive summary | Counted from the loop: warnings, earliest lead, your reports and what they became |
| Driver monitor | Already real (webcam gaze); its state now shows on the dash |
| Dashcam AI | Already real on any video |

## 3. The in-dash screen: where the most scope is

The dash is the surface a carmaker would actually ship, so it should feel like a product: glanceable while driving, deep when parked.

### Built (2026-12-08)

1. **Stopping-distance envelope in the lane view:** a band ahead of your car to where you could stop (dry or wet, ×1.25 at night), and a fainter band to the "critical" edge. A hazard inside it turns the band red. Explains the warning logic without words.
2. **Tap an alert for the evidence:** a sheet over the lane view with every source (who, how, how long ago), confidence, state and why it is in your lane, plus **Still there** and **Not there**, which send real evidence.
3. **One-tap report rail:** Pothole, Water, Debris, Stalled car. Sends a real report from your car's position and lane; a toast follows it from "noticed" to "confirmed".
4. **Network feed:** the last few messages the network fused for your route, like a radio log: "Car ahead, MH-03 AK 5530 · dashcam · pedestrian · 4 s ago".
5. **Voice alerts toggle** on the status bar, using the cockpit's speech and directional chime.
6. **Drive summary** at the end of the loop: warnings given, earliest lead time, hazards on route, your reports.

### Next for the dash

| Idea | Why it matters | Effort |
|---|---|---|
| **Take the wheel:** drive your car with the keyboard or a gamepad; warnings react to your real speed and lane | Judges feel the lead time instead of reading it | 1–2 days (the ego is scripted today) |
| **Safer route:** compare two routes by fused risk; one tap to switch | Shows route risk, already computed for ops | 4 h |
| **Marathi voice and units** in the settings drawer | Regional voice beyond Hindi | 2 h |
| **HUD mode:** a minimal layout for a windshield projection, big and high-contrast | Shows the same data can live on the glass | 3 h |
| **Parked mode:** when stopped, the dash expands into a map of everything nearby with history | Deep detail only when it is safe | 4 h |
| **SOS:** a crash-detected countdown that shares location (simulated call) | Golden-hour story, clearly marked as simulated | 3 h |
| **Driver score and coaching:** smooth braking, attention, speed vs limit, at the end of a drive | Insurer and fleet value | 4 h |

## 4. Other surfaces (short list)

- **City twin:** a hazard inspector panel with the fusion maths and sliders; an adoption slider that thins the connected cars and shows confirmation slowing down.
- **Phone:** shake or tap the phone to report a pothole through the real IMU path; live status of each report.
- **Ops console:** a repair board (open, assigned, fixed, verified by pass-by) driven by real events.
- **Multiplayer demo:** judges scan a QR, their phones join as cars; a hazard confirms only when two of them report it.

## 5. Order of work

1. Traffic common sense and the six dash features above (done).
2. Indicators, loop fade, slowing for breakers and water; route strip, settings with Hindi voice, phone pairing, shortcuts, moment links (done, pass 2 below).
3. Lane advice your car follows, the 3D lane view, the voice switch, test footage for Dashcam AI (done, pass 3 below).
4. Take the wheel.
5. Twin inspector and the multiplayer demo.

## 6. Visual and interactivity, pass 2

### Built (2026-12-08)

| What | Where | Detail |
|---|---|---|
| **Indicators** | Every vehicle, all 3D views and the dash lane view | Amber lamps at the corners blink at 1.5 Hz from 1.6 s before a lane change until it is done; your car and the car ahead signal too |
| **Hazard lights** | Stalled and crashed cars | Both indicators flash amber, in place of the red brake lights they used before |
| **Slow zones** | Background traffic | Cars ease down at 1.8 m/s² before the unpainted speed breaker (to about 12 km/h), standing water (16 km/h), the pothole and crash debris in their lane, and hold that speed through them. Tested |
| **Replay fade** | City twin, cockpit, in-dash screen | The last 0.7 s and first 0.8 s of the 48 s loop fade through black with "Replaying the scenario", instead of everything jumping back |
| **Moment links** | Any surface | `?scenario=jvlr-night&t=22.5&pause=1` opens that second; a link with only `scenario` switches scenario and keeps the shared time. "Copy a link to this moment" in the command palette and the dash settings |
| **Next on your route** | In-dash map | The three nearest hazards ahead with lane, distance and seconds away, red when critical |
| **Settings drawer** | In-dash status bar (gear) | Warnings: all, or critical only (filters the alert card, the route strip, lane advice and voice). Voice in English or Hindi ("गड्ढा। लेन 2, 40 मीटर आगे।"), with a note when the device has no Hindi voice. Stopping-distance envelope on or off. Saved on the device |
| **Pair your phone** | Settings drawer | A QR that opens the phone app on the same scenario; its reports appear on the dash |
| **Keyboard** | In-dash screen | P pothole, W water, D debris, S stalled car, V voice, Esc closes the sheet or drawer (digits still switch surfaces) |
| **Clock fix** | Shared clock | Local controls and links always win over a clock stamped ahead of this device, so an old tab can no longer lock the scenario picker |

### Further ideas

| Idea | What a judge would see | Effort |
|---|---|---|
| **Take the wheel** | Drive your car with the keyboard or a gamepad; warnings react to your real speed and lane | 1–2 days |
| **Twin hazard inspector** | Click any hazard on the twin: its sources, the noisy-OR maths, and sliders for reliability and age that move the state live | 4 h |
| **Adoption slider** | Thin the connected cars from 20% to 1% and watch confirmation slow down | 4 h |
| **Multiplayer join** | Judges scan a QR; their phones become cars; a hazard confirms only when two of them report it | 1 day |
| **Cross-street traffic** | Cars on the side streets that go on their green at the JVLR junctions | 3–4 h |
| **Two-wheelers filtering** | Bikes slip between lanes and up to the stop line at queues | 2 h |
| **Horns and traffic sound** | A short horn when a car brakes hard behind you; a quiet traffic bed in the cockpit | 1–2 h |
| **Rain on the dash glass** | Drops and wiper streaks over the in-dash map in the monsoon scenario | 2 h |
| **HUD mode** | A minimal, high-contrast layout for a windshield projection | 3 h |
| **Parked mode** | When stopped, the dash opens into a map of everything nearby, with history | 4 h |

## 7. Pass 3: the advice is followed, the lane view in 3D

### Built (2026-12-11)

| What | Where | Detail |
|---|---|---|
| **Advice your car follows** | Cockpit, in-dash screen, scenarios | Advice has a kind (left, right, stay, slow, stop) and its own windshield sign; every scenario's advice was rewritten to match the car. A test fails if a lane change is not advised first in the same direction, if the car moves during "stay", or if "stop" and "slow" do not stop or slow it |
| **Barricade footprint** | Scene, traffic, tests | One list places the cones, water barriers and frame; traffic avoids all of it, and the tests check every piece |
| **Voice switch** | Every screen | Shared and saved on the device; off cancels speech mid-sentence and drops anything queued |
| **3D lane view** | In-dash screen | Shader road with the advised lane, chevrons, stopping envelope and hazard zones; clear-coat car models with soft shadows; pinned hazards with distance |
| **Car models** | Every 3D view | Hatchback, sedan and SUV from side profiles, with arches, glasshouse, mirrors, lamps and side indicators |
| **Test footage** | Dashcam AI | Files in `app/test-videos` listed under the player when run locally, one click to open; recommended videos with what each tests |
