# How it works: the narrated walkthrough

A guided, narrated tour of the technology, played over the live city twin. Press **How it works** on `/twin` (next to Film mode) or pick "How it works" in the command palette (`Ctrl/Cmd + K`). It runs about four and a half minutes with the voice on, and follows one warning from start to finish:

1. **The road.** The twin of Powai and the story: a bus stopped at the kerb on JVLR at night, a person about to step out in front of it.
2. **Sensors in the car.** The camera flies into the car ahead (MH-03 AK 5530), draws it as an x-ray and lights its sensors one group at a time: front camera and four 360° cameras, 77 GHz radar, the IMU in the airbag unit with wheel-speed and steering-angle sensors, GNSS and the 4G/5G telematics unit, and the CAN bus that already connects them to the head unit.
3. **Seeing it.** The story plays: the car's left 360° camera catches the person (a 3D detection box counts the sightings, 1 of 3, 2 of 3, 3 of 3) and the on-device gate explains why it waits for three.
4. **The report.** The actual report fields, with this moment's values and their size, and what never leaves the car.
5. **To the cloud.** The report travels to a roadside cell tower over MQTT, then the camera rises with it to the SuRaksha cloud stack above the city.
6. **In the cloud.** Six stages light up in turn: ingest, map matching, association, fusion, relevance, push. An oncoming car's camera agrees, the engine combines the two and the hazard becomes confirmed. The hazard is pushed to every connected car in the area and each car's own software decides.
7. **The warning.** Your car chimes and shows the alert while the bus still hides the person; the story plays on until your own camera finally sees them.
8. **Why it holds up.** One source can only make a hazard possible; cars that pass and see nothing vote it away; every kind of source feeds the same engine.

## Controls

| Control | Key |
|---|---|
| Pause and resume (resuming restarts the current line) | Space |
| Back: restart this part, or go to the one before | Left arrow |
| Skip to the next part | Right arrow |
| Mute the voice (captions keep the timing) | M |
| Leave, back to the twin as it was | Esc |

Click any part on the chapter bar to jump there. The voice menu lists the browser's English voices, best first: natural Indian, British and American English voices (Edge has the best ones), then Google's, then any other. The choice and the mute are saved on the device. On a phone the figures panel opens from the sliders button.

## Every number comes from the engine

Nothing in the narration or the figures panel is typed in. `world/howItWorks.ts` runs the scripted reports through the same fusion engine, relevance filter and on-device gate the app uses, and the script (`world/demoScript.ts`) fills its lines from those results. If the scenario or the engine changes, the narration changes with it. A test checks that every line is filled, that the walkthrough's sum matches the engine's confidence, and that your car is warned before its own camera sees the person. Another plays the whole walkthrough on a simulated clock: every beat in order, each holding or playing the story at the second it says, and skip, back, pause and leaving (the twin's scenario and layers come back as they were).

With the current scenario and engine:

| Moment | Figure |
|---|---|
| Car ahead's camera, second 22.3 | person 0.88; weight 0.8 × 0.88 = 0.704: **possible** |
| Oncoming car's camera, second 22.9 | person 0.81; weight 0.648 (the first report has faded to 0.692) |
| Fused | 1 − (1 − 0.692) × (1 − 0.648) = 0.892, two sources: **confirmed** |
| Your car then | 58 m away at 29 km/h, 7.3 s to reach it, stopping distance 20.9 m (night margin): **critical** |
| Pushed to | 11 connected cars within 500 m; 10 have already passed it and stay quiet |
| Your own camera | sees the person at second 27.5: a **5.2 s** head start, by then 16 km/h and 34 m away |
| The report | 195 bytes as JSON; about 350 bytes on the wire with its signature and MQTT framing |

## What the walkthrough says about data

- Video frames are analysed on the car (or the phone) and dropped. Only the short text report leaves.
- Objects are checked every frame (about 28 ms on a phone GPU); the road surface every 1.5 s; the IMU runs at 50 to 100 Hz; GNSS at 1 Hz.
- An object is reported after 3 sightings in 2 s; road damage after 3 checks in a row, each at least 55% and 25 points over "clear road"; then at most one report per hazard type every 10 s.
- When nothing is found, nothing is sent. A photo is sent only when a person chooses to report one.
- The cloud fuses reports and pushes them to the cars in the area; each car's own software checks route, lane and distance (it looks 450 m or 45 s ahead).

## Honest notes

- The scenario is simulated; the panel says so on every step.
- Hardware figures (camera resolution, radar range, CAN speed) are typical for cars sold in India today, not measured.
- Reports are signed in the production design (IEEE 1609.2 style certificates). This prototype does not sign them yet; the panel says so.
- The oncoming car is drawn on the far carriageway. The twin simulates one direction of JVLR, so the car is placed where the oncoming lanes would be.

## Code map

| File | Role |
|---|---|
| `world/howItWorks.ts` | The story's facts, computed from the scenario and the engine |
| `world/demoScript.ts` | Eight chapters, 28 beats: the narration templates, what each beat shows, and when the story holds or plays |
| `world/demo.ts` | The director: moves the shared clock (pause, seek, play only), speaks each line, waits for the line and the visuals, then moves on |
| `sense/narrator.ts` | Its own voice, separate from the in-car voice switch; one sentence per utterance |
| `three/demoCamera.ts` | Where things stand (tower, cloud stack, the oncoming car) and the camera for every shot |
| `three/Demo3D.tsx` | The x-ray car and its sensors, the detection box, the tower, the cloud stack, the travelling reports, the area rings |
| `surfaces/Demo.tsx` | Captions, the figures panel, the chapter bar and the controls |
