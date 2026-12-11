// "How it works": the facts the guided demo states, computed from the scenario and the engine.
// Nothing here is typed in. Every number comes from the scripted sensor reports, the fusion
// engine, the relevance filter and the on-device gate, so the narration always matches what the
// prototype does.
import { decay, fuse, HALF_LIFE, MOVING_GAP, RADIUS, RELIABILITY, THRESHOLD } from '../engine/fusion'
import { driverFeed, stoppingDistance, type RouteThreat, type Tier } from '../engine/relevance'
import type { HazardKind, Observation, SourceKind, Threat, ThreatState, V2 } from '../engine/types'
import { DEFAULT_GATE } from '../sense/gate'
import { toLatLon } from './corridor'
import { EGO_PLATE, SCOUT_PLATE, egoAbsS, egoSpeed, sampleAgents, type ScriptObs, type World } from './scenario'

/** The story the demo tells: the pedestrian behind the bus on JVLR at night. */
export const STORY_SCENARIO = 'jvlr-night'

export interface SourceWeight {
  who: string
  sourceId: string
  source: SourceKind
  reliability: number
  conf: number
  /** time fade of this source's latest report, 1 = fresh */
  fade: number
  /** reliability × confidence × reputation × fade */
  weight: number
}

export interface FusionAt {
  t: number
  state: ThreatState
  confidence: number
  /** one per independent source, its strongest report */
  sources: SourceWeight[]
  pos: V2
}

export interface EgoAt {
  t: number
  /** metres from your car to the hazard, along the road */
  ahead: number
  /** m/s */
  speed: number
  /** seconds to reach it at this speed */
  ttr: number
  tier: Tier | null
  /** reaction plus braking distance, with the night margin when it applies */
  stop: number
  horizon: number
}

/** A connected car in the area the warning is pushed to, and what its own relevance filter decides. */
export interface AreaCar {
  id: string
  verdict: 'warn' | 'past' | 'far' | 'off'
  tier: Tier | null
  /** metres from the car to the hazard along the road; negative once it has passed */
  ahead: number
}

export interface StoryFacts {
  kind: HazardKind
  road: string
  /** the car ahead's first report */
  first: ScriptObs
  /** the first report from a different source that joins the same hazard */
  second: ScriptObs
  /** your car's own first sighting */
  own: ScriptObs
  lat: number
  lon: number
  /** where the hazard is on the route at the first report */
  s: number
  offset: number
  atFirst: FusionAt
  atSecond: FusionAt
  egoFirst: EgoAt
  egoSecond: EgoAt
  egoOwn: EgoAt
  /** seconds between the first warning and your own camera seeing it */
  lead: number
  radius: number
  movingGapS: number
  halfLifeS: number
  thresholds: typeof THRESHOLD
  gate: typeof DEFAULT_GATE
  reliability: typeof RELIABILITY
  /** connected cars in the area the hazard is pushed to, at the second report */
  area: AreaCar[]
  /** metres around the hazard that count as its area */
  areaRadius: number
  night: boolean
  wet: boolean
}

/** Scripted reports known at second t, as the engine sees them (times in ms from the loop start). */
export function observationsAt(world: World, t: number): Observation[] {
  return world.script.filter((o) => o.at <= t).map(({ at, key, ...o }) => ({ ...o, id: key, t: at * 1000 }))
}

/** Each independent source's weight in a threat at time `now` (ms), exactly as the engine counts it. */
export function sourceWeights(th: Threat, now: number): SourceWeight[] {
  const best = new Map<string, SourceWeight>()
  for (const o of th.observations) {
    if (o.t > now || o.polarity === -1 || o.resolve) continue
    const fade = decay(now - o.t, th.kind)
    const weight = RELIABILITY[o.source] * o.conf * (o.reputation ?? 1) * fade
    const was = best.get(o.sourceId)
    if (!was || weight > was.weight) best.set(o.sourceId, { who: o.who, sourceId: o.sourceId, source: o.source, reliability: RELIABILITY[o.source], conf: o.conf, fade, weight })
  }
  return [...best.values()]
}

/** The noisy-OR the engine uses: 1 − Π(1 − w). */
export function noisyOr(weights: number[]) {
  return 1 - weights.reduce((m, w) => m * (1 - w), 1)
}

/** The engine's view of the hazard that holds the report `key`, at second t. */
export function fusionAt(world: World, key: string, t: number): FusionAt | null {
  const now = t * 1000
  const th = fuse(observationsAt(world, t), now).find((x) => x.observations.some((o) => o.id === key))
  if (!th) return null
  return { t, state: th.state, confidence: th.confidence, sources: sourceWeights(th, now), pos: th.pos }
}

function conditions(world: World) {
  return { wet: world.scenario.rain, night: world.scenario.time === 'night' }
}

function routeThreat(world: World, id: string, kind: HazardKind, state: ThreatState, pos: V2): RouteThreat {
  const pr = world.path.project(pos[0], pos[1])
  return { id, kind, state, s: pr.s, offset: pr.offset, onRoute: pr.dist < 10 }
}

/** Your car against the hazard at second t: distance, speed, time to reach, and how loudly it is told. */
export function egoAt(world: World, t: number, kind: HazardKind, state: ThreatState, pos: V2): EgoAt {
  const s = egoAbsS(world, t)
  const speed = egoSpeed(world, t)
  const rt = routeThreat(world, 'story', kind, state, pos)
  const c = conditions(world)
  const item = driverFeed([rt], { s, offset: world.egoLane(t), speed }, c)[0]
  const ahead = rt.s - s
  return {
    t,
    ahead,
    speed,
    ttr: ahead / Math.max(speed, 3),
    tier: item?.tier ?? null,
    stop: stoppingDistance(Math.max(speed, 3), c.wet) * (c.night ? 1.25 : 1),
    horizon: Math.max(450, Math.max(speed, 3) * 45),
  }
}

const DT = 0.05
export const AREA_RADIUS = 500
/** Every connected car within the hazard's area at second t, with the verdict of its own relevance
 * filter (the engine's driverFeed, run with that car's position, lane and speed). */
export function areaAt(world: World, t: number, kind: HazardKind, state: ThreatState, pos: V2, radius = AREA_RADIUS): AreaCar[] {
  const rt = routeThreat(world, 'story', kind, state, pos)
  const c = conditions(world)
  const k = Math.min(world.egoS.length - 2, Math.max(0, Math.round(t / DT)))
  const out: AreaCar[] = []
  for (const a of sampleAgents(world, t).map((x) => ({ ...x }))) {
    if (!a.connected || Math.hypot(a.x - pos[0], a.z - pos[1]) > radius) continue
    let speed: number
    let other = false
    if (a.id === 'ego') speed = egoSpeed(world, t)
    else if (a.id === 'scout') speed = speedOf(world, 'scout', t)
    else if (a.role === 'ambient') {
      const tr = world.traffic[Number(a.id.slice(1))]
      if (!tr) continue
      other = !!tr.opposite
      speed = (tr.s[Math.min(tr.s.length - 1, k + 2)] - tr.s[Math.max(0, k - 2)]) / (4 * DT)
    } else continue
    const pr = world.path.project(a.x, a.z)
    const item = other ? undefined : driverFeed([rt], { s: pr.s, offset: pr.offset, speed }, c)[0]
    const ahead = rt.s - pr.s
    const horizon = Math.max(450, Math.max(speed, 3) * 45)
    const verdict: AreaCar['verdict'] = item ? 'warn' : other ? 'off' : ahead < -5 ? 'past' : ahead > horizon ? 'far' : 'off'
    out.push({ id: a.id, verdict, tier: item?.tier ?? null, ahead })
  }
  return out.sort((x, y) => x.ahead - y.ahead)
}

/** Everything the walkthrough states, for this world. Null when the story's reports are missing. */
export function storyFacts(world: World): StoryFacts | null {
  const vision = world.script.filter((o) => o.source === 'vision' && o.at >= 0 && (o.polarity ?? 1) === 1)
  const first = vision.find((o) => o.sourceId === SCOUT_PLATE)
  if (!first) return null
  const kind = first.kind
  const radius = RADIUS[kind]
  const near = (o: ScriptObs) => o.kind === kind && Math.hypot(o.pos[0] - first.pos[0], o.pos[1] - first.pos[1]) <= radius * 2
  const second = vision.find((o) => near(o) && o.sourceId !== SCOUT_PLATE && o.sourceId !== EGO_PLATE && o.at > first.at && o.at - first.at < MOVING_GAP / 1000)
  const own = vision.find((o) => near(o) && o.sourceId === EGO_PLATE && o.at > first.at)
  if (!second || !own) return null
  const atFirst = fusionAt(world, first.key, first.at)
  const atSecond = fusionAt(world, first.key, second.at)
  const atOwn = fusionAt(world, first.key, own.at)
  if (!atFirst || !atSecond) return null
  const { lat, lon } = toLatLon(world.data, first.pos[0], first.pos[1])
  const pr = world.path.project(first.pos[0], first.pos[1])
  const c = conditions(world)
  return {
    kind,
    road: world.scenario.road,
    first,
    second,
    own,
    lat,
    lon,
    s: pr.s - world.sStart,
    offset: pr.offset,
    atFirst,
    atSecond,
    egoFirst: egoAt(world, first.at, kind, atFirst.state, atFirst.pos),
    egoSecond: egoAt(world, second.at, kind, atSecond.state, atSecond.pos),
    egoOwn: egoAt(world, own.at, kind, atOwn?.state ?? atSecond.state, own.pos),
    lead: own.at - first.at,
    radius,
    movingGapS: MOVING_GAP / 1000,
    halfLifeS: HALF_LIFE[kind] / 1000,
    thresholds: THRESHOLD,
    gate: DEFAULT_GATE,
    reliability: RELIABILITY,
    area: areaAt(world, second.at, kind, atSecond.state, atSecond.pos),
    areaRadius: AREA_RADIUS,
    night: c.night,
    wet: c.wet,
  }
}

// ---------- the report that leaves the car: its real fields and size ----------

/** The report as it would leave the car, with the values of this moment. */
export function reportPayload(f: StoryFacts, world: World) {
  const scout = sampleAgents(world, f.first.at).find((a) => a.id === 'scout')
  const heading = scout ? ((((scout.heading * 180) / Math.PI) % 360) + 360) % 360 : 0
  const speed = speedOf(world, 'scout', f.first.at)
  return {
    v: 1,
    type: f.kind,
    conf: f.first.conf,
    lat: +f.lat.toFixed(6),
    lon: +f.lon.toFixed(6),
    acc_m: 2.5,
    off_m: +f.offset.toFixed(1),
    hdg: Math.round(heading),
    kmh: +(speed * 3.6).toFixed(1),
    t_ms: Math.round(f.first.at * 1000),
    src: f.first.source,
    dev: f.first.sourceId,
    model: 'effdet-lite0-int8',
  }
}

/** Bytes of the report as compact JSON, as it would be sent. */
export function payloadBytes(p: object) {
  return new TextEncoder().encode(JSON.stringify(p)).length
}

/** Speed of your car or the car ahead at second t, m/s. */
export function speedOf(world: World, who: 'ego' | 'scout', t: number) {
  if (who === 'ego') return egoSpeed(world, t)
  const tab = world.scoutS
  const at = (x: number) => {
    const f = Math.min(tab.length - 1.001, Math.max(0, x / DT))
    const i = Math.floor(f)
    return tab[i] * (1 - (f - i)) + tab[i + 1] * (f - i)
  }
  const a = Math.max(0, t - 0.2)
  const b = t + 0.2
  return (at(b) - at(a)) / (b - a)
}

/** Longitudinal acceleration of a car at second t, m/s² (negative when braking). */
export function accelOf(world: World, who: 'ego' | 'scout', t: number) {
  return (speedOf(world, who, t + 0.15) - speedOf(world, who, Math.max(0, t - 0.15))) / 0.3
}

// ---------- small formatting helpers shared by the narration and the panel ----------

export const two = (x: number) => x.toFixed(2)
export const kmh = (ms: number) => Math.round(ms * 3.6)
export const metres = (m: number) => Math.round(m)
export const secs = (s: number) => s.toFixed(1)
