// The "How it works" walkthrough: eight chapters, one line of narration per beat. Every number in
// a line is filled in from the story facts (world/howItWorks.ts), which come from the engine, so
// the words always match what the prototype computes. `say` is spoken; `text`, when present, is
// the caption with written units and technical names.
import type { ThreatState } from '../engine/types'
import { kmh, metres, secs, two, type StoryFacts } from './howItWorks'

export type ChapterId = 'road' | 'sensors' | 'seeing' | 'report' | 'uplink' | 'cloud' | 'warning' | 'trust'

export const CHAPTERS: { id: ChapterId; title: string }[] = [
  { id: 'road', title: 'The road' },
  { id: 'sensors', title: 'Sensors in the car' },
  { id: 'seeing', title: 'Seeing it' },
  { id: 'report', title: 'The report' },
  { id: 'uplink', title: 'To the cloud' },
  { id: 'cloud', title: 'In the cloud' },
  { id: 'warning', title: 'The warning' },
  { id: 'trust', title: 'Why it holds up' },
]

/** Which sensors glow in the x-ray car. */
export type Focus = 'cams' | 'radar' | 'motion' | 'position' | 'network' | 'leftcam' | null

export type Stage = 'ingest' | 'match' | 'associate' | 'fuse' | 'relevance' | 'push'
export const STAGES: { id: Stage; title: string; line: string }[] = [
  { id: 'ingest', title: 'Ingest', line: 'MQTT broker, device certificate, duplicates dropped' },
  { id: 'match', title: 'Map matching', line: 'GPS fix snapped to road and lane' },
  { id: 'associate', title: 'Association', line: 'Same kind, same place, same time: one hazard' },
  { id: 'fuse', title: 'Fusion', line: 'Reliability-weighted noisy-OR, state from thresholds' },
  { id: 'relevance', title: 'Relevance', line: 'Pushed to the area; each car checks route, lane, distance' },
  { id: 'push', title: 'Push', line: 'Open MQTT connection back to every car in the area' },
]

export type Shot =
  | 'city'
  | 'bus'
  | 'carReveal'
  | 'carFront'
  | 'carRadar'
  | 'carMotion'
  | 'carRoof'
  | 'carNet'
  | 'detect'
  | 'report'
  | 'tower'
  | 'rise'
  | 'cloud'
  | 'second'
  | 'area'
  | 'areaEgo'
  | 'egoAlert'
  | 'chase'
  | 'egoSees'
  | 'pullout'
  | 'end'

export type Panel =
  | 'twin'
  | 'cast'
  | 'car'
  | 'cams'
  | 'radar'
  | 'motion'
  | 'position'
  | 'network'
  | 'live'
  | 'detector'
  | 'payload'
  | 'transparency'
  | 'uplink'
  | 'host'
  | 'ingest'
  | 'match'
  | 'associate'
  | 'fuse1'
  | 'fuse2'
  | 'area'
  | 'alert'
  | 'result'
  | 'trust'
  | 'sources'
  | 'summary'

export type BeatTime = { hold: number } | { play: [number, number] }

export interface Beat {
  id: string
  chapter: ChapterId
  say: (f: StoryFacts) => string
  text?: (f: StoryFacts) => string
  time: (f: StoryFacts) => BeatTime
  shot: Shot
  panel: Panel
  /** seconds the visuals need, whatever the narration */
  min?: number
  /** the car ahead drawn as an x-ray */
  xray?: boolean
  focus?: Focus
  detect?: 'scout' | 'ego'
  packet?: 'up' | 'cloud' | 'second' | 'down'
  stage?: Stage
  /** show the cloud stack */
  cloud?: boolean
  area?: boolean
  alert?: boolean
  chime?: boolean
  /** the oncoming car that sends the second report */
  oncoming?: boolean
}

const stateWord: Record<ThreatState, string> = {
  potential: 'a possible',
  noticed: 'a possible',
  confirmed: 'a confirmed',
  predicted: 'a predicted',
  resolved: 'a resolved',
  faded: 'a faded',
}
const stateName: Record<ThreatState, string> = {
  potential: 'possible',
  noticed: 'possible',
  confirmed: 'confirmed',
  predicted: 'predicted',
  resolved: 'resolved',
  faded: 'faded',
}

/** The hazard's name as the in-car screen gives it. */
export function hazardName(f: StoryFacts) {
  if (f.kind === 'pedestrian') return f.first.note ? `pedestrian crossing ${f.first.note}` : 'pedestrian crossing'
  return f.kind.replace('-', ' ')
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const numberWord = (n: number) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'][n] ?? String(n)

/** Times the walkthrough holds the story at. */
export const tTour = (f: StoryFacts) => +(f.first.at - 1.9).toFixed(2)
export const tSeen = (f: StoryFacts) => +(f.own.at + 0.1).toFixed(2)

export const BEATS: Beat[] = [
  // ---------- The road ----------
  {
    id: 'twin',
    chapter: 'road',
    say: () => "This is SuRaksha Mesh, live on a digital twin of Powai in Mumbai, built from OpenStreetMap. Let's follow one warning, from the moment a car sees danger to the moment the car behind is told.",
    time: (f) => ({ hold: tTour(f) }),
    shot: 'city',
    panel: 'twin',
    min: 6,
  },
  {
    id: 'bus',
    chapter: 'road',
    say: () => 'A bus has stopped at the kerb on the Link Road. Someone is about to step out in front of it, hidden from every car behind.',
    text: () => 'A bus has stopped at the kerb on JVLR. Someone is about to step out in front of it, hidden from every car behind.',
    time: (f) => ({ hold: tTour(f) }),
    shot: 'bus',
    panel: 'cast',
    min: 4,
  },
  // ---------- Sensors in the car ----------
  {
    id: 'inside',
    chapter: 'sensors',
    say: () => "The car ahead is an ordinary connected car. Let's look inside it.",
    time: (f) => ({ hold: tTour(f) }),
    shot: 'carReveal',
    panel: 'car',
    xray: true,
    min: 4,
  },
  {
    id: 'cams',
    chapter: 'sensors',
    say: () => 'Behind the mirror, a front camera records 30 frames a second. Under the mirrors and on the tailgate, 360 degree cameras watch the sides.',
    text: () => 'Behind the mirror, a front camera records 30 frames a second. Under the mirrors and on the tailgate, 360° cameras watch the sides.',
    time: (f) => ({ hold: tTour(f) }),
    shot: 'carFront',
    panel: 'cams',
    xray: true,
    focus: 'cams',
  },
  {
    id: 'radar',
    chapter: 'sensors',
    say: () => 'Behind the front bumper, a 77 gigahertz radar measures distance and closing speed, out to about 200 metres, in rain or in the dark.',
    text: () => 'Behind the front bumper, a 77 GHz radar measures distance and closing speed, out to about 200 m, in rain or in the dark.',
    time: (f) => ({ hold: tTour(f) }),
    shot: 'carRadar',
    panel: 'radar',
    xray: true,
    focus: 'radar',
  },
  {
    id: 'motion',
    chapter: 'sensors',
    say: () => 'In the airbag unit, an inertial sensor measures acceleration and rotation up to 100 times a second. Wheel speed and steering angle sensors reveal hard braking and swerves.',
    text: () => 'In the airbag unit, an IMU measures acceleration and rotation up to 100 times a second. Wheel-speed and steering-angle sensors reveal hard braking and swerves.',
    time: (f) => ({ hold: tTour(f) }),
    shot: 'carMotion',
    panel: 'motion',
    xray: true,
    focus: 'motion',
  },
  {
    id: 'position',
    chapter: 'sensors',
    say: () => 'On the roof, satellite positioning places the car within a few metres, and a 4G or 5G telematics unit keeps it online.',
    text: () => 'On the roof, GNSS places the car within a few metres, and a 4G/5G telematics unit keeps it online.',
    time: (f) => ({ hold: tTour(f) }),
    shot: 'carRoof',
    panel: 'position',
    xray: true,
    focus: 'position',
  },
  {
    id: 'network',
    chapter: 'sensors',
    say: () => "All of them share the car's internal network, the CAN bus. SuRaksha's edge software reads it on the head unit, so no new hardware is needed. Cars without a camera use the driver's phone or a dashcam.",
    time: (f) => ({ hold: tTour(f) }),
    shot: 'carNet',
    panel: 'network',
    xray: true,
    focus: 'network',
  },
  // ---------- Seeing it ----------
  {
    id: 'watch',
    chapter: 'seeing',
    say: () => 'Now watch. As the car ahead passes the bus, its left camera catches someone stepping out.',
    time: (f) => ({ play: [tTour(f), f.first.at] }),
    shot: 'detect',
    panel: 'live',
    xray: true,
    focus: 'leftcam',
    detect: 'scout',
  },
  {
    id: 'detector',
    chapter: 'seeing',
    say: (f) => `Every frame runs through an object detector on the device, in about 28 milliseconds. A person must be seen in ${f.gate.minHits} frames within ${f.gate.windowMs / 1000} seconds before the car says anything.`,
    text: (f) => `Every frame runs through EfficientDet-Lite0 (int8) on the device, in about 28 ms. A person must be seen in ${f.gate.minHits} frames within ${f.gate.windowMs / 1000} s before the car says anything.`,
    time: (f) => ({ hold: f.first.at }),
    shot: 'detect',
    panel: 'detector',
    xray: true,
    focus: 'leftcam',
    detect: 'scout',
  },
  // ---------- The report ----------
  {
    id: 'payload',
    chapter: 'report',
    say: () => 'The video never leaves the car. What leaves is a short report: what it saw, where, how sure, and when.',
    time: (f) => ({ hold: f.first.at }),
    shot: 'report',
    panel: 'payload',
    xray: true,
    focus: 'network',
    detect: 'scout',
  },
  {
    id: 'transparency',
    chapter: 'report',
    say: () => 'With its signature and framing, that is about 350 bytes. When nothing is found, nothing is sent, and a photo goes only when a person chooses to send one.',
    time: (f) => ({ hold: f.first.at }),
    shot: 'report',
    panel: 'transparency',
    xray: true,
    focus: 'network',
    detect: 'scout',
  },
  // ---------- To the cloud ----------
  {
    id: 'tower',
    chapter: 'uplink',
    say: () => 'The report goes out over 4G or 5G to the nearest cell tower, using MQTT, a protocol built for millions of small messages on patchy networks.',
    text: () => 'The report goes out over 4G/5G to the nearest cell tower, using MQTT over TLS, a protocol built for millions of small messages on patchy networks.',
    time: (f) => ({ hold: f.first.at }),
    shot: 'tower',
    panel: 'uplink',
    xray: true,
    packet: 'up',
    min: 3.4,
  },
  {
    id: 'rise',
    chapter: 'uplink',
    say: () => 'From the tower it travels to the SuRaksha cloud, hosted in India, usually in well under a second.',
    time: (f) => ({ hold: f.first.at }),
    shot: 'rise',
    panel: 'host',
    packet: 'cloud',
    cloud: true,
    min: 4.6,
  },
  // ---------- In the cloud ----------
  {
    id: 'ingest',
    chapter: 'cloud',
    say: () => "Every report passes through the same pipeline. First, ingest: the broker checks the car's certificate and drops duplicates.",
    time: (f) => ({ hold: f.first.at }),
    shot: 'cloud',
    panel: 'ingest',
    stage: 'ingest',
    cloud: true,
  },
  {
    id: 'match',
    chapter: 'cloud',
    say: (f) => `Map matching snaps the satellite position onto the road: the Link Road, ${metres(Math.abs(f.offset))} metres ${f.offset < 0 ? 'left' : 'right'} of the centre line, at the kerb. A person crossing counts for every lane.`,
    text: (f) => `Map matching snaps the GPS fix onto the road: JVLR, ${Math.abs(f.offset).toFixed(1)} m ${f.offset < 0 ? 'left' : 'right'} of the centre line, at the kerb. A person crossing counts for every lane.`,
    time: (f) => ({ hold: f.first.at }),
    shot: 'cloud',
    panel: 'match',
    stage: 'match',
    cloud: true,
  },
  {
    id: 'associate',
    chapter: 'cloud',
    say: (f) => `Association groups reports of the same kind within ${f.radius} metres and ${f.movingGapS} seconds into one hazard.`,
    text: (f) => `Association groups reports of the same kind within ${f.radius} m and ${f.movingGapS} s into one hazard.`,
    time: (f) => ({ hold: f.first.at }),
    shot: 'cloud',
    panel: 'associate',
    stage: 'associate',
    cloud: true,
  },
  {
    id: 'fuse1',
    chapter: 'cloud',
    say: (f) => {
      const s = f.atFirst.sources[0]
      return `Fusion weighs each source by how reliable it is. A car camera counts ${s.reliability}. Times the detector's ${s.conf}, that is ${two(s.weight)}: ${stateWord[f.atFirst.state]} ${f.kind}.`
    },
    time: (f) => ({ hold: f.first.at }),
    shot: 'cloud',
    panel: 'fuse1',
    stage: 'fuse',
    cloud: true,
  },
  {
    id: 'second',
    chapter: 'cloud',
    say: (f) => `${secs(f.second.at - f.first.at)} seconds later, an oncoming car's camera sees the same person, at ${f.second.conf}. Its report takes the same path up.`,
    text: (f) => `${secs(f.second.at - f.first.at)} s later, an oncoming car's camera sees the same person, at ${f.second.conf}. Its report takes the same path up.`,
    time: (f) => ({ hold: f.second.at }),
    shot: 'second',
    panel: 'fuse2',
    cloud: true,
    packet: 'second',
    oncoming: true,
    min: 3.6,
  },
  {
    id: 'fuse2',
    chapter: 'cloud',
    say: (f) => {
      const [a, b] = f.atSecond.sources
      const n = f.atSecond.sources.length
      return `Combined, 1 minus ${two(1 - a.weight)} times ${two(1 - (b?.weight ?? 0))} is ${two(f.atSecond.confidence)}. ${numberWord(n)} independent sources, above ${f.thresholds.confirm}: ${stateName[f.atSecond.state]}.`
    },
    text: (f) => {
      const [a, b] = f.atSecond.sources
      const n = f.atSecond.sources.length
      return `Combined: 1 − ${two(1 - a.weight)} × ${two(1 - (b?.weight ?? 0))} = ${two(f.atSecond.confidence)}. ${numberWord(n)} independent sources, above ${f.thresholds.confirm}: ${stateName[f.atSecond.state]}.`
    },
    time: (f) => ({ hold: f.second.at }),
    shot: 'cloud',
    panel: 'fuse2',
    stage: 'fuse',
    cloud: true,
  },
  {
    id: 'relevance',
    chapter: 'cloud',
    say: (f) => `The cloud pushes the hazard to all ${f.area.length} connected cars in this area, and each car's own software checks its route, lane and distance.`,
    time: (f) => ({ hold: f.second.at }),
    shot: 'area',
    panel: 'area',
    stage: 'push',
    cloud: true,
    area: true,
    packet: 'down',
    min: 3.6,
  },
  {
    id: 'verdicts',
    chapter: 'cloud',
    say: (f) => {
      const passed = f.area.filter((c) => c.verdict === 'past').length
      const head = passed ? `${numberWord(passed)} of them ${passed === 1 ? 'has' : 'have'} already passed it, so ${passed === 1 ? 'it stays' : 'they stay'} quiet. ` : ''
      return `${head}Yours is ${metres(f.egoSecond.ahead)} metres behind, ${Math.round(f.egoSecond.ttr)} seconds away. For you, it is ${f.egoSecond.tier ?? 'not shown'}.`
    },
    text: (f) => {
      const passed = f.area.filter((c) => c.verdict === 'past').length
      const head = passed ? `${numberWord(passed)} of them ${passed === 1 ? 'has' : 'have'} already passed it, so ${passed === 1 ? 'it stays' : 'they stay'} quiet. ` : ''
      return `${head}Yours is ${metres(f.egoSecond.ahead)} m behind, ${secs(f.egoSecond.ttr)} s away. For you, it is ${f.egoSecond.tier ?? 'not shown'}.`
    },
    time: (f) => ({ hold: f.second.at }),
    shot: 'areaEgo',
    panel: 'area',
    stage: 'relevance',
    cloud: true,
    area: true,
  },
  // ---------- The warning ----------
  {
    id: 'alert',
    chapter: 'warning',
    say: (f) => `Your car chimes, and the screen says it: ${hazardName(f)}, ${metres(f.egoSecond.ahead)} metres. The bus still hides them from your driver.`,
    text: (f) => `Your car chimes, and the screen says it: ${cap(hazardName(f))}, ${metres(f.egoSecond.ahead)} m. The bus still hides them from your driver.`,
    time: (f) => ({ hold: f.second.at }),
    shot: 'egoAlert',
    panel: 'alert',
    alert: true,
    chime: true,
  },
  {
    id: 'drive',
    chapter: 'warning',
    say: () => 'Your driver still cannot see them, and the car is already slowing.',
    time: (f) => ({ play: [f.second.at, tSeen(f)] }),
    shot: 'chase',
    panel: 'live',
    alert: true,
  },
  {
    id: 'seen',
    chapter: 'warning',
    say: (f) => `Only now does your own camera see them, ${secs(f.lead)} seconds after the first warning. By then your car is down to ${kmh(f.egoOwn.speed)} kilometres an hour, ${metres(f.egoOwn.ahead)} metres away.`,
    text: (f) => `Only now does your own camera see them, ${secs(f.lead)} s after the first warning. By then your car is down to ${kmh(f.egoOwn.speed)} km/h, ${metres(f.egoOwn.ahead)} m away.`,
    time: (f) => ({ hold: tSeen(f) }),
    shot: 'egoSees',
    panel: 'result',
    alert: true,
    detect: 'ego',
  },
  // ---------- Why it holds up ----------
  {
    id: 'trust',
    chapter: 'trust',
    say: () => 'One car alone can only make a hazard possible. It takes a second, independent source to confirm it, so one faulty sensor cannot raise a false alarm.',
    time: (f) => ({ hold: tSeen(f) }),
    shot: 'pullout',
    panel: 'trust',
  },
  {
    id: 'sources',
    chapter: 'trust',
    say: () => 'Cars that pass the spot and see nothing vote a hazard away. Swerves, phone jolts, city cameras and citizen photos feed the same engine.',
    time: (f) => ({ hold: tSeen(f) }),
    shot: 'pullout',
    panel: 'sources',
  },
  {
    id: 'close',
    chapter: 'trust',
    say: () => 'Every car a sensor. Every sensor shared. This is SuRaksha Mesh.',
    time: (f) => ({ hold: tSeen(f) }),
    shot: 'end',
    panel: 'summary',
    min: 3,
  },
]

export const chapterIndex = (id: ChapterId) => CHAPTERS.findIndex((c) => c.id === id)
export const firstBeatOf = (c: number) => BEATS.findIndex((b) => b.chapter === CHAPTERS[c]?.id)
export const beatText = (b: Beat, f: StoryFacts) => (b.text ?? b.say)(f)
