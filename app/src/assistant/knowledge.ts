// What the assistant can answer: a fixed list of questions with checked answers. Nothing is
// generated. Figures come from MoRTH, the engine's own constants and the project docs; business
// numbers are labelled as a model. To add an answer: add an entry here, then a line in
// docs/ASSISTANT.md (a test checks that every question is listed there).
import type { FeedView, ThreatView } from '../world/store'
import type { World } from '../world/scenario'

export interface AskContext {
  world: World | null
  feed: FeedView[]
  threats: ThreatView[]
  t: number
}

export type Topic = 'About the project' | 'How it works' | 'Safety logic' | 'Features' | 'Data, privacy and vehicles' | 'Feasibility and business' | 'Right now in the demo' | 'Team and links'

export interface Fact {
  id: string
  topic: Topic
  /** the question as listed for people to pick */
  q: string
  /** other ways people ask it */
  alts: string[]
  /** the concepts that define the question */
  keys: string[]
  /** every group must be present in a question (any one concept from each group) */
  need: string[][]
  /** wordings that are unmistakably this question */
  patterns?: RegExp[]
  /** the answer; [label](href) makes a link */
  a: string | ((ctx: AskContext) => string)
  src?: string
}

const ENGINE = 'https://github.com/vizsh/suraksha/blob/main/docs/ENGINE.md'
const WORD: Record<string, string> = { confirmed: 'confirmed', potential: 'possible', noticed: 'noticed', predicted: 'predicted', resolved: 'resolved', faded: 'faded' }

export const FACTS: Fact[] = [
  // ------------------------------------------------------------------ about
  {
    id: 'what',
    topic: 'About the project',
    q: 'What is SuRaksha Mesh?',
    alts: ['what does this project do', 'tell me about suraksha', 'what is this app', 'give me an overview', 'explain the idea', 'describe the system', 'what is the product', 'summary of the project'],
    keys: ['project', 'overview'],
    need: [['project', 'overview', 'idea']],
    patterns: [/^\s*what('s| is) (suraksha|this|it)( mesh)?\s*\??\s*$/],
    a: 'SuRaksha Mesh is a prototype road-safety network for Indian roads. Cars, phones, buses and city cameras report what they see as small signed messages (about 350 bytes, never video). A fusion engine confirms each hazard from independent sources, and each driver is warned only about what is in their lane and inside their stopping distance. Try the [city twin](/twin) or the [in-dash screen](/car).',
  },
  {
    id: 'problem',
    topic: 'About the project',
    q: 'What problem does it solve?',
    alts: ['why is this needed', 'what is the problem', 'why does india need this', 'what issue are you addressing', 'what is wrong with roads today', 'what problem are you solving'],
    keys: ['problem', 'need'],
    need: [['problem', 'why', 'need']],
    a: 'Drivers are warned too late about hazards that someone else on the road has already seen: a person stepping out from behind a bus, a pothole under monsoon water, a barricade at night. In 2023, 1,72,890 people died on India’s roads, 35,203 of them pedestrians and 77,539 two-wheeler riders. The information exists; it just never reaches the next driver.',
    src: 'MoRTH, Road Accidents in India 2023',
  },
  {
    id: 'stats',
    topic: 'About the project',
    q: 'How many people die on Indian roads?',
    alts: ['road accident statistics in india', 'how many road deaths', 'accident numbers', 'how many pedestrians die', 'road death toll', 'how many accidents happen in india', 'fatalities on indian roads', 'how many two wheeler riders die', 'pothole deaths', 'how many people died on the roads last year'],
    keys: ['death', 'india', 'statistic'],
    need: [['death', 'accident', 'statistic', 'injury']],
    a: 'In 2023 India recorded 4,80,583 road accidents, 1,72,890 deaths and 4,62,825 injuries: about one death every three minutes. Pedestrians were 35,203 of the dead (20.4%) and two-wheeler riders 77,539 (44.8%). Potholes caused 2,161 deaths, up 16% on 2022.',
    src: 'MoRTH, Road Accidents in India 2023',
  },
  {
    id: 'benefits',
    topic: 'About the project',
    q: 'Who does it help?',
    alts: ['who benefits', 'who are the users', 'who is it for', 'target users', 'stakeholders', 'who gains from this'],
    keys: ['benefit', 'user'],
    need: [['benefit', 'user', 'helpword']],
    patterns: [/\bwho('s| is)? (it|this) for\b/, /\bwho\b.*\b(useful|valuable)\b/],
    a: 'Drivers get one warning for the thing in their lane, seconds before they could see it. Two-wheeler riders get pothole and open-manhole warnings. Pedestrians become visible to every connected car approaching. Cities get verified, located defects and repairs confirmed by passing cars. Insurers and fleets get a live road-risk layer.',
  },
  {
    id: 'existing',
    topic: 'About the project',
    q: 'Why don’t existing solutions solve this?',
    alts: ['what about google maps', 'how is it different from mappls', 'current solutions', 'competitors', 'how is this better than adas', 'what is the gap', 'what makes it different', 'how is it different from existing systems'],
    keys: ['existing', 'solution', 'different'],
    need: [['existing', 'solution', 'competitor', 'nav', 'adas', 'nhai', 'different', 'gap']],
    a: 'Navigation apps such as Mappls and Google Maps warn about fixed accident-prone zones, for every lane, so drivers tune them out. NHAI’s AI dashcams survey about 40,000 km of highways weekly, not city streets live. Complaint apps take days. A car’s own ADAS can’t see through a bus, and each carmaker’s cloud is a silo. SuRaksha Mesh shares verified, short-lived hazards across all of them in seconds.',
  },
  // ------------------------------------------------------------------ how it works
  {
    id: 'how',
    topic: 'How it works',
    q: 'How does it work?',
    alts: ['how does suraksha work', 'explain the workflow', 'what happens step by step', 'walk me through the system', 'what is the pipeline', 'how does the system work'],
    keys: ['work'],
    need: [['work']],
    a: 'A car, phone or camera sees something; an on-device check drops unstable detections; the device sends a signed 350-byte report; the fusion engine combines it with other reports about the same spot and decides its state (noticed, possible, confirmed, resolved); then each car nearby is warned only if the hazard is in its lane and within reach. Cars that pass and see nothing help clear it.',
  },
  {
    id: 'confirm',
    topic: 'Safety logic',
    q: 'How does it decide a hazard is real?',
    alts: ['how do you identify a threat', 'when is a hazard confirmed', 'how is a threat verified', 'what makes a hazard confirmed', 'confirmation thresholds', 'how do you know a hazard is real'],
    keys: ['confirm', 'hazard'],
    need: [['confirm', 'real']],
    a: 'A hazard is a state, not a single detection. Each report adds evidence and the engine fuses independent sources: fused confidence of 0.12 makes it noticed, 0.35 possible, and 0.75 with at least two independent sources confirmed. One device repeating itself counts once, so a single car can never confirm a hazard on its own.',
    src: 'docs/ENGINE.md',
  },
  {
    id: 'maths',
    topic: 'Safety logic',
    q: 'How is the confidence calculated?',
    alts: ['noisy or formula', 'fusion maths', 'how are sources combined', 'how do you fuse reports', 'confidence score', 'what is the formula', 'how is the probability computed'],
    keys: ['confidence', 'calculate', 'fusion'],
    need: [['confidence', 'calculate', 'fusion']],
    a: `Each source’s evidence is reliability × detector confidence × reputation × 0.5^(age ÷ half-life). Sources combine by noisy-OR: P = 1 − Π(1 − e). Example: a car camera at 0.80 gives e = 0.64 (possible); an oncoming car at 0.88 gives 0.704; together 1 − 0.36 × 0.296 = 0.893, confirmed. Cars that pass and see nothing pull it down. Details in [ENGINE.md](${ENGINE}).`,
    src: 'docs/ENGINE.md',
  },
  {
    id: 'reliability',
    topic: 'Safety logic',
    q: 'How much is each source trusted?',
    alts: ['reliability weights', 'which source is most reliable', 'how much do you trust a citizen report', 'weight of cctv', 'how reliable is a dashcam', 'source weights', 'compare cctv and resident reports'],
    keys: ['reliability', 'source', 'trust'],
    need: [['reliability', 'trust']],
    a: 'Reliability weights: traffic operator 1.00, city CCTV 0.85, car dashcam 0.80, crash history 0.75, driver monitor 0.70, resident report 0.55, phone accelerometer 0.45, swerve cluster 0.40. A resident’s reports also carry a reputation that grows as their reports are confirmed.',
    src: 'docs/ENGINE.md',
  },
  {
    id: 'halflife',
    topic: 'Safety logic',
    q: 'How long does a hazard stay on the map?',
    alts: ['what is the half life', 'when does a hazard expire', 'how long do reports last', 'how fast do warnings fade', 'decay of evidence', 'pothole half life', 'how long does a pedestrian warning stay'],
    keys: ['decay', 'long', 'stay'],
    need: [['decay', 'long', 'stay']],
    a: 'Each kind of hazard fades at its own rate (half-life): pedestrian 4 s, erratic driver 20 s, animal 3 min, stalled vehicle 20 min, debris 2 h, waterlogging 3 h, barricade 12 h, open manhole 7 days, pothole 45 days, speed breaker 1 year, unknown obstacle 30 min. A person moves in seconds; a pothole stays for weeks.',
    src: 'docs/ENGINE.md',
  },
  {
    id: 'falsealarm',
    topic: 'Safety logic',
    q: 'How do you avoid false alarms?',
    alts: ['what if a detection is wrong', 'false positives', 'wrong warnings', 'what if the camera makes a mistake', 'how do you prevent errors', 'how do you avoid false alerts'],
    keys: ['wrong', 'prevent'],
    need: [['wrong']],
    a: 'Three filters. On the device, an object must be seen 3 times within 2 seconds inside the road ahead (not the footpath) before it is reported. In the network, two independent sources are needed to confirm. In the car, only one warning shows at a time, and possible hazards are shown softly, never as alarms.',
    src: 'docs/DETECTION.md',
  },
  {
    id: 'hidden',
    topic: 'Safety logic',
    q: 'How do you warn about someone hidden behind a bus?',
    alts: ['how do you know the pedestrian is not visible to other cars', 'can it see through a bus', 'occlusion', 'blind spot warning', 'pedestrian crossing behind a bus', 'how early is the warning', 'how much earlier does the driver know'],
    keys: ['hidden', 'pedestrian', 'bus', 'visible'],
    need: [['hidden', 'visible', 'blind', 'bus']],
    a: 'In the night scenario the car ahead sees a person stepping out from behind a stopped bus at 22.3 s, and an oncoming car agrees at 22.9 s. Your car is warned at once, with a see-through marker, while its own camera only sees them at 27.5 s: 5.2 s after the first warning, 4.6 s after confirmation. The engine tests the line from your seat to the person against the bus’s footprint to draw them as hidden.',
  },
  {
    id: 'pothole',
    topic: 'Safety logic',
    q: 'How do you locate a pothole?',
    alts: ['how are potholes detected', 'how do you find potholes', 'pothole detection', 'how do you know where a pothole is', 'which lane is the pothole in', 'how does a phone detect a pothole'],
    keys: ['pothole', 'locate', 'detect'],
    need: [['pothole'], ['locate', 'detect', 'lane', 'how', 'where', 'identify', 'confirm']],
    a: 'Three kinds of evidence meet at one spot. A phone or car accelerometer feels the jolt, and its GPS fix is snapped to the road and lane. A camera classifies the patch when it can see it. Three cars swerving within 15 m in 10 minutes add evidence too. Reports within 8 m are treated as one pothole; in the night scenario four sources fuse to 0.925.',
  },
  {
    id: 'relevance',
    topic: 'Safety logic',
    q: 'Who gets warned, and when?',
    alts: ['which drivers get the alert', 'when do you warn a driver', 'what makes a warning critical', 'why did i get this warning', 'how far ahead do you warn', 'who receives the warning'],
    keys: ['warn', 'critical'],
    need: [['warn']],
    a: 'Only hazards on your route ahead, in or next to your lane, within max(450 m, speed × 45 s). A warning is critical when the hazard is confirmed, in your lane, and either closer than 1.8 × your stopping distance or under 8 seconds away; otherwise it is an advisory. People, water, animals and risk zones count for every lane.',
    src: 'docs/ENGINE.md',
  },
  {
    id: 'stopping',
    topic: 'Safety logic',
    q: 'How is stopping distance worked out?',
    alts: ['braking distance', 'how far does a car need to stop', 'stopping distance at 50 kmh', 'braking on a wet road', 'what is the stopping distance'],
    keys: ['stopping', 'brake', 'distance'],
    need: [['stopping', 'brake']],
    a: 'Stopping distance = speed × 1.5 s of reaction + v² ÷ (2 × deceleration), with 6.5 m/s² on a dry road and 4.5 m/s² on a wet one, and ×1.25 at night. At 50 km/h that is 35.7 m dry and 42.3 m wet. The in-dash lane view draws it as a band in front of your car.',
    src: 'docs/ENGINE.md',
  },
  {
    id: 'clear',
    topic: 'Safety logic',
    q: 'How does a hazard get cleared?',
    alts: ['what happens after a pothole is fixed', 'pass by verification', 'how is a repair verified', 'when does a warning disappear', 'negative evidence', 'when is a hazard resolved'],
    keys: ['clear'],
    need: [['clear']],
    a: 'A car that passes the spot after the last sighting and sees nothing sends negative evidence (worth 0.6 × its reliability and confidence); only cars that didn’t report it count. In the night scenario, debris confirmed at 0.873 fell to 0.282, then 0.160, and was resolved. The city console shows it as cleared, which is also how a repair is verified.',
    src: 'docs/ENGINE.md',
  },
  {
    id: 'swerve',
    topic: 'Safety logic',
    q: 'What if nobody reports a hazard?',
    alts: ['swerve clusters', 'unknown obstacle', 'cars swerving', 'implicit detection', 'harsh braking events', 'cars swerving at the same spot'],
    keys: ['swerve', 'unknown'],
    need: [['swerve', 'unknown', 'harsh']],
    patterns: [/\b(nobody|no one|no-one) (reports?|names?|sees?)\b/],
    a: 'Cars react to hazards even when nobody names them. When 3 different cars swerve within 15 m of each other in 10 minutes, the engine adds an “unknown obstacle” at that spot (confidence 0.55, plus 0.1 per extra car, up to 0.95), which a camera or a report can later name.',
    src: 'docs/ENGINE.md',
  },
  {
    id: 'monsoon',
    topic: 'Safety logic',
    q: 'How do you predict waterlogging?',
    alts: ['monsoon warning', 'flood prediction', 'rain forecast', 'water on the road', 'how do you know a road will flood'],
    keys: ['water', 'predict', 'rain'],
    need: [['water', 'rain']],
    a: 'The ops console checks the Open-Meteo rain forecast for the next 6 hours against the lowest points of the road network, from elevation data. If 8 mm or more is expected, those low points become predicted waterlogging before any car drives into water. In the monsoon scenario live reports then confirm it: possible at 3.1 s, confirmed (0.848) at 7.1 s.',
  },
  // ------------------------------------------------------------------ features
  {
    id: 'monitor',
    topic: 'Features',
    q: 'How does the driver monitor work?',
    alts: ['fatigue detection', 'drowsiness detection', 'does it know when my eyes are off the road', 'distracted driver', 'does it watch my eyes', 'microsleep', 'webcam monitoring'],
    keys: ['fatigue', 'eye', 'distract'],
    need: [['fatigue', 'eye', 'distract', 'webcam']],
    a: 'It uses your webcam and runs entirely on your device (MediaPipe Face Landmarker); no video leaves it. It combines head pose with where your irises point, so looking down at a phone with a level head still counts. Eyes off the road for 2 s raises a warning (the threshold from the NHTSA 100-car study); eyes closed for 1.2 s is a microsleep. Try it in the [cockpit](/drive).',
  },
  {
    id: 'dashcam',
    topic: 'Features',
    q: 'What does Dashcam AI do?',
    alts: ['how does the camera detect hazards', 'which ai model do you use', 'can i upload a video', 'object detection model', 'how does the detector work', 'can i test it with my own video'],
    keys: ['dashcam', 'detect', 'model'],
    need: [['dashcam', 'model', 'video', 'detect']],
    a: 'It runs on your device: EfficientDet-Lite0 finds people, vehicles and animals in each frame, and a CLIP check reads the road surface (pothole, water, clear). Detections pass a strict check before becoming reports. Open [Dashcam AI](/dashcam) with your camera or any dashcam video, played at 0.5× to 16×.',
    src: 'docs/DETECTION.md',
  },
  {
    id: 'surfaces',
    topic: 'Features',
    q: 'What screens are in the prototype?',
    alts: ['what can i see in the demo', 'which pages are there', 'where do i start', 'how do i navigate the prototype', 'keyboard shortcuts', 'list of screens'],
    keys: ['screen'],
    need: [['screen']],
    patterns: [/\bwhere (do|should) i start\b/],
    a: 'City twin [/twin](/twin), in-dash screen [/car](/car), cockpit [/drive](/drive), phone app [/app](/app), city operations [/ops](/ops), Dashcam AI [/dashcam](/dashcam) and the scenario clock [/director](/director). Press Ctrl or Cmd + K anywhere to jump to a screen, a hazard or a story moment; keys 0 to 6 switch screens.',
  },
  {
    id: 'dash',
    topic: 'Features',
    q: 'What can the in-dash screen do?',
    alts: ['car screen features', 'what does the dashboard show', 'in dash display', 'head unit features', 'dashboard features'],
    keys: ['dash'],
    need: [['dash']],
    a: 'It shows 3D navigation along your lane, a lane view of every car and hazard at its real distance, your stopping distance and the speed cluster. Tap an alert to see its evidence and answer “Still there” or “Not there”; report a pothole, water, debris or a stalled car in one tap; turn on voice alerts; and see a summary at the end of the drive. [Open it](/car).',
  },
  {
    id: 'scenarios',
    topic: 'Features',
    q: 'Which scenarios can I try?',
    alts: ['what situations are simulated', 'list of scenarios', 'how do i change the scenario', 'what test cases are there', 'other scenarios'],
    keys: ['scenario'],
    need: [['scenario']],
    a: 'Five 48-second scenarios on real Powai roads: night on JVLR (someone behind a bus), monsoon on Adi Shankaracharya Marg (water hiding an open manhole), a school morning on Orchard Avenue (children behind a school bus), late night on JVLR (cattle and a wrong-way rider), and a rush-hour crash. Choose one from the chip next to the logo, or with Ctrl or Cmd + K.',
  },
  {
    id: 'report',
    topic: 'Features',
    q: 'How do I report a hazard?',
    alts: ['how do i report a pothole', 'can citizens report hazards', 'send a report from my phone', 'one tap report', 'how can residents contribute'],
    keys: ['report'],
    need: [['report']],
    a: 'On the [phone app](/app), open Report, pick the hazard and send it (a photo is optional); on the [in-dash screen](/car), tap Pothole, Water, Debris or Stalled. A report starts as noticed and becomes confirmed when an independent source agrees, and you can follow its status. Residents earn Street Guardian points: 20 per report and 50 more when it is confirmed.',
  },
  {
    id: 'ops',
    topic: 'Features',
    q: 'What does the city operations console do?',
    alts: ['how does the bmc use it', 'work orders', 'municipal dashboard', 'what do repair crews get', 'blackspots', 'what does the city get'],
    keys: ['city', 'ops'],
    need: [['city', 'ops', 'workorder', 'crew', 'blackspot']],
    a: 'The [operations console](/ops) shows the fused, lane-level picture with every hazard’s sources and confidence. Crews get ranked work orders; when a crew marks a repair, passing cars verify the road is clear. It ranks blackspots, watches the monsoon forecast, and exports GeoJSON and CSV for municipal systems.',
  },
  {
    id: 'routerisk',
    topic: 'Features',
    q: 'Can it pick a safer route?',
    alts: ['safest route', 'route risk', 'avoid dangerous roads', 'alternative routes'],
    keys: ['route', 'safe'],
    need: [['route'], ['safe', 'alternative', 'hazard']],
    a: 'Yes. The phone app compares real OSRM routes by risk per kilometre, not only by time, and names the hazards on each, so a driver can pick the safer one.',
  },
  // ------------------------------------------------------------------ data, privacy, vehicles
  {
    id: 'brands',
    topic: 'Data, privacy and vehicles',
    q: 'How does data move between different car brands?',
    alts: ['can a tata car talk to a maruti', 'cross brand communication', 'interoperability', 'how do trucks and scooters share hazards', 'what standards do you use', 'different manufacturers'],
    keys: ['brand', 'transmit', 'standard'],
    need: [['brand', 'standard', 'truck']],
    a: 'Every vehicle speaks the same small message: hazard type, position, lane, heading, confidence, source, time and a signature, which maps field for field to the SAE J2735 and ETSI DENM standards carmakers already use. A Maruti, a Hyundai or a Tata car sends it through its carmaker’s cloud or directly; trucks and buses through their AIS-140 trackers; scooters and older cars through a phone or dashcam.',
  },
  {
    id: 'transport',
    topic: 'Data, privacy and vehicles',
    q: 'How is data sent between vehicles?',
    alts: ['what network does it use', 'what is v2x', 'does it use c v2x', 'cellular or radio', 'what is the latency', 'does it need internet', 'how do cars communicate', '4g or 5g'],
    keys: ['transmit', 'network', 'v2x'],
    need: [['transmit', 'network', 'v2x', 'cellular', 'radio', 'latency', 'internet']],
    a: 'Over the 4G and 5G networks India already has (100 ms to 1 s) today; over direct C-V2X radio at 5.9 GHz (under 100 ms) as that spectrum opens (TRAI consulted on it in 2026); and phone to phone over Bluetooth or Wi-Fi Direct in dead zones. The payload is the same 350-byte report on all three. In this prototype, devices share events through a small server on Vercel.',
  },
  {
    id: 'twowheeler',
    topic: 'Data, privacy and vehicles',
    q: 'Does it work for two-wheelers?',
    alts: ['scooter riders', 'what about bikes', 'motorcycle riders', 'riders without a screen'],
    keys: ['twowheeler'],
    need: [['twowheeler']],
    a: 'Two-wheeler riders were 44.8% of India’s road deaths in 2023, so the design includes them: a phone in a handlebar mount is the sensor (its accelerometer feels potholes), and warnings are meant to be heard through a helmet headset rather than read. In the prototype, the [phone app](/app) shows the same warnings and turns accelerometer jolts into pothole reports.',
  },
  {
    id: 'hardware',
    topic: 'Data, privacy and vehicles',
    q: 'Does it need new hardware?',
    alts: ['what sensors are needed', 'do i need a special device', 'what hardware is required', 'what about older cars', 'what equipment do cars need', 'do i have to buy a new device'],
    keys: ['hardware', 'sensor'],
    need: [['hardware', 'sensor', 'older']],
    a: 'No new hardware for phones, or for cars that already have a modem and a camera. Phones use their camera, accelerometer and GPS; connected cars such as Suzuki Connect cars need a software update; older cars can join with a dashcam or the driver’s phone.',
  },
  {
    id: 'privacy',
    topic: 'Data, privacy and vehicles',
    q: 'What about privacy?',
    alts: ['do you send video', 'is my data safe', 'do you track me', 'personal data', 'what about faces and number plates', 'dpdp act', 'does video go to the cloud'],
    keys: ['privacy', 'video'],
    need: [['privacy', 'face', 'plate', 'video', 'data']],
    a: 'No video ever leaves a car or phone: only the 350-byte hazard report. Faces and number plates are not sent, positions are pseudonymous, and in production every message would be signed with IEEE 1609.2 certificates, which use rotating pseudonyms, under India’s DPDP Act 2023. The driver monitor’s video stays on your device.',
  },
  {
    id: 'trust',
    topic: 'Data, privacy and vehicles',
    q: 'What stops fake or spam reports?',
    alts: ['can someone spam the network', 'malicious reports', 'what about hackers', 'fake hazards', 'security of the network', 'spam reports', 'flood the network with fake reports'],
    keys: ['spam', 'security'],
    need: [['spam', 'security', 'sign', 'reputation']],
    a: 'A single source can never confirm anything: confirmation needs two independent sources, and one device repeating itself counts once. Reports carry a reputation that grows when they are confirmed, and cars passing a fake hazard and seeing nothing clear it. In production, messages would be signed per device so they can’t be forged.',
  },
  {
    id: 'datause',
    topic: 'Data, privacy and vehicles',
    q: 'How much data does it use?',
    alts: ['data usage', 'bandwidth', 'how many mb per month', 'mobile data cost', 'message size'],
    keys: ['bandwidth', 'data'],
    need: [['bandwidth', 'message', 'data']],
    a: 'About 3.2 MB per car per month (around 38 MB a year), because cars send hazard reports, not video. At TRAI’s figure of ₹8.02 per GB, that is about ₹0.31 of data per car per year. For comparison, one hour of dashcam video at 8 Mbps is 3.6 GB.',
    src: 'TRAI',
  },
  {
    id: 'stack',
    topic: 'Data, privacy and vehicles',
    q: 'What is the tech stack?',
    alts: ['which technologies are used', 'what is it built with', 'which frameworks', 'what programming language', 'is it made with react'],
    keys: ['stack'],
    need: [['stack']],
    a: 'React 19, Vite 8 and TypeScript; three.js r187 with React Three Fiber for the 3D; Zustand, Tailwind CSS v4 and Motion for the interface; MediaPipe and transformers.js (CLIP) for on-device AI. Data from OpenStreetMap, Esri imagery, OSRM routing and Open-Meteo weather. Hosted on Vercel, with Upstash Redis to sync devices.',
  },
  {
    id: 'real',
    topic: 'Data, privacy and vehicles',
    q: 'What is real and what is simulated?',
    alts: ['is this real data', 'which parts are simulated', 'is the traffic real', 'is it a real deployment', 'is the demo real'],
    keys: ['real', 'simulate'],
    need: [['real', 'simulate']],
    patterns: [/\b(is|are) (it|this|the \w+) (real|fake|simulated|scripted)\b/],
    a: 'Real: the fusion engine, the detection check, Dashcam AI, the webcam driver monitor, OpenStreetMap roads and buildings of Powai, live Open-Meteo weather and rain forecasts, OSRM routes, and your own reports. Simulated: the vehicles in each scenario and their sensor reports, and the crash history behind predicted risk zones (labelled synthetic).',
  },
  {
    id: 'tests',
    topic: 'Data, privacy and vehicles',
    q: 'How do you know the engine works?',
    alts: ['is it tested', 'unit tests', 'validation', 'evidence that it works', 'how accurate is it'],
    keys: ['test', 'accuracy'],
    need: [['test', 'accuracy']],
    patterns: [/\bhow (do|can) (you|we|i) (know|tell|be sure) (that )?(it|the engine|this|the system) works?\b/],
    a: 'Automated tests cover the engine (fusion, decay, lifecycle, relevance), the detection check, the gaze maths and every scenario: that no car ever drives through anything, and that every hazard is confirmed from its own evidence. The approach builds on published work such as MIT’s Pothole Patrol and Microsoft Research’s Nericell for sensing roads with phones.',
  },
  // ------------------------------------------------------------------ feasibility, business
  {
    id: 'business',
    topic: 'Feasibility and business',
    q: 'How does it make money?',
    alts: ['business model', 'revenue model', 'who pays for it', 'what is the pricing', 'how much does it cost', 'monetization'],
    keys: ['business'],
    need: [['business']],
    a: 'Drivers and riders use it free. The model (assumptions, not results): carmakers pay about ₹250 per connected car per year, cities ₹1.2 to 2.4 crore a year for the operations console, insurers ₹40 per policy per year, and fleets ₹600 per vehicle per year. On those assumptions, revenue reaches about ₹114 crore in year 5 and turns EBITDA-positive in year 2.',
    src: 'Project report, business model',
  },
  {
    id: 'maruti',
    topic: 'Feasibility and business',
    q: 'Why Maruti Suzuki?',
    alts: ['why partner with maruti', 'how does it fit suzuki connect', 'what does maruti gain', 'maruti market share', 'how would maruti use it'],
    keys: ['maruti'],
    need: [['maruti']],
    a: 'How fast hazards are confirmed depends on how many cars are connected, and Maruti Suzuki sells about 4 in 10 new passenger cars in India (17,95,259 domestic sales in FY25). Suzuki Connect cars already carry a modem and GPS, so joining is a software update; SmartPlay head units can show the warnings; and the Arena and Nexa network can fit dashcams to older cars.',
    src: 'Maruti Suzuki FY25 results',
  },
  {
    id: 'adoption',
    topic: 'Feasibility and business',
    q: 'How many connected cars are needed?',
    alts: ['what adoption is needed', 'does it work with few users', 'does it work with only a few cars', 'how fast is a hazard confirmed', 'network density', 'one percent adoption'],
    keys: ['adoption'],
    need: [['adoption', 'few', 'percent']],
    a: 'A hazard is confirmed when two independent cars report it: on a road carrying Q vehicles an hour with a share p connected, that takes about 2 ÷ (Q × p). On a busy Mumbai road (1,500 vehicles an hour) it is 16 minutes at 0.5%, 8 minutes at 1%, 4 at 2% and 1.6 at 5%. Phones count from day one.',
  },
  {
    id: 'feasibility',
    topic: 'Feasibility and business',
    q: 'Is it feasible to deploy?',
    alts: ['can this be built for real', 'is it practical', 'what about regulations', 'is it legal', 'what is the rollout plan', 'how would a pilot work'],
    keys: ['feasible', 'deploy'],
    need: [['feasible', 'deploy', 'regulation', 'pilot']],
    a: 'Nothing waits on new hardware or new law: the cellular path works today, and C-V2X is an upgrade when spectrum is allocated (TRAI consulted on it in 2026). Data stays in India under the DPDP Act, buses and trucks already carry AIS-140 trackers, and a first pilot would be one city, one carmaker and the phone app.',
  },
  {
    id: 'impact',
    topic: 'Feasibility and business',
    q: 'What impact can it have?',
    alts: ['how many lives can it save', 'what difference will it make', 'expected results', 'impact numbers'],
    keys: ['impact', 'life', 'save'],
    need: [['impact', 'life', 'save']],
    a: 'We don’t claim a number of lives saved. For scale: every 1% fewer pedestrian deaths is 352 lives a year, and every 1% fewer two-wheeler deaths 775 (MoRTH 2023 counts). In the bus scenario the driver gets 5.2 s more warning, about 43 m at 30 km/h, more than the 35.7 m needed to stop from 50 km/h on a dry road.',
    src: 'MoRTH, Road Accidents in India 2023',
  },
  // ------------------------------------------------------------------ live
  {
    id: 'live-route',
    topic: 'Right now in the demo',
    q: 'What is on my route right now?',
    alts: ['any hazards ahead', 'what is ahead of me', 'current warnings', 'what should i watch for', 'hazards on my route now'],
    keys: ['ahead', 'now', 'hazard'],
    need: [['ahead', 'now']],
    a: (c) => {
      if (!c.world) return 'The road is still loading. Ask again in a moment.'
      const ahead = c.feed
        .filter((f) => f.ahead > 0 && f.threat.state !== 'predicted' && f.threat.kind !== 'risk-zone')
        .sort((x, y) => x.ahead - y.ahead)
        .slice(0, 3)
      const when = `${c.world.scenario.short}, second ${Math.floor(c.t)}`
      if (!ahead.length) return `Nothing on your route right now (${when}).`
      return `On your route now (${when}): ${ahead.map((f) => `${f.threat.label}, ${WORD[f.threat.state] ?? f.threat.state}, ${f.threat.lane}, ${Math.round(f.ahead)} m ahead`).join('; ')}.`
    },
  },
  {
    id: 'live-scenario',
    topic: 'Right now in the demo',
    q: 'Which scenario is playing?',
    alts: ['what is happening now', 'current scenario', 'what scenario is this', 'what time is it in the scenario'],
    keys: ['scenario', 'now'],
    need: [['scenario', 'now'], ['now']],
    patterns: [/\b(which|what) scenario is (this|playing|running|on)\b/],
    a: (c) => (c.world ? `${c.world.scenario.title}. Second ${Math.floor(c.t)} of 48. ${c.world.scenario.summary}` : 'The scenario is still loading. Ask again in a moment.'),
  },
  {
    id: 'live-count',
    topic: 'Right now in the demo',
    q: 'How many hazards are confirmed right now?',
    alts: ['how many threats are there', 'count of hazards', 'how many warnings now', 'how many hazards are on the map'],
    keys: ['hazard', 'many', 'confirm'],
    need: [['hazard'], ['many']],
    a: (c) => {
      const live = c.threats.filter((x) => x.state !== 'faded' && x.state !== 'resolved' && x.kind !== 'risk-zone')
      const n = (s: string) => live.filter((x) => x.state === s).length
      return `Right now: ${n('confirmed')} confirmed, ${n('potential')} possible and ${n('noticed')} noticed, plus ${c.threats.filter((x) => x.state === 'predicted').length} predicted risk zones.`
    },
  },
  // ------------------------------------------------------------------ team, links
  {
    id: 'team',
    topic: 'Team and links',
    q: 'Who built it?',
    alts: ['who made this', 'team members', 'who is the team', 'team outliers', 'who are the creators', 'who is jeevesh bodhani', 'who is shreyas kale', 'who is swayam panchal', 'who is rishit lahoti', 'who is jeevesh', 'who is shreyas', 'who is swayam', 'who is rishit'],
    keys: ['team', 'build'],
    need: [['team', 'build', 'jeevesh', 'shreyas', 'swayam', 'rishit']],
    a: 'Team Outliers: Jeevesh Bodhani, Shreyas Kale, Swayam Panchal and Rishit Lahoti, for the Maruti Suzuki Innovation × IIT Bombay E-Summit Ideathon 2026.',
  },
  {
    id: 'links',
    topic: 'Team and links',
    q: 'Where can I try it or see the code?',
    alts: ['github link', 'source code', 'live demo link', 'repository', 'website url', 'deployed link'],
    keys: ['link', 'code'],
    need: [['link', 'code']],
    a: 'Live prototype: [app-brown-three-50.vercel.app](https://app-brown-three-50.vercel.app). Source code: [github.com/vizsh/suraksha](https://github.com/vizsh/suraksha).',
  },
  {
    id: 'future',
    topic: 'Team and links',
    q: 'What is next for the project?',
    alts: ['future plans', 'roadmap', 'what will you build next', 'next steps', 'future scope'],
    keys: ['future'],
    need: [['future']],
    a: 'Next: running it in a real car on any road (live GPS, map data fetched as you drive, an OBD-II reader), a detector fine-tuned on Indian road data, learned reporter reputation, a fleet console and a Suzuki Connect pilot. See the [roadmap](https://github.com/vizsh/suraksha/blob/main/docs/ROADMAP.md).',
  },
  {
    id: 'help',
    topic: 'Team and links',
    q: 'What can I ask you?',
    alts: ['what questions can you answer', 'list of questions', 'what do you know', 'help me', 'what can you do'],
    keys: ['question'],
    need: [['question', 'ask', 'answer']],
    patterns: [/^\s*(help|help me|menu|options|commands|\?)\s*[.!?]*\s*$/, /\bwhat (can|do) you (know|answer|do)\b/, /\bwhat can i ask\b/],
    a: 'I answer the questions in the list below, and questions that clearly mean the same thing. If I am not sure what you mean, I show the closest questions instead of guessing; if it isn’t on the list, I say I don’t know.',
  },
]

export const TOPICS: Topic[] = ['About the project', 'How it works', 'Safety logic', 'Features', 'Data, privacy and vehicles', 'Feasibility and business', 'Right now in the demo', 'Team and links']
