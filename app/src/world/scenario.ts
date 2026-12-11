// The world for one scenario: the route, your car and the car ahead, everything standing or moving
// on the road, the scripted sensor reports, and the background traffic. Scenarios themselves are
// defined in scenarios.ts; this file turns one into positions and timings.
import { ROAD_WIDTH, buildRisk, chainRoad, Path, type CorridorData, type RiskField, type V2 } from './corridor'
import { LOOP } from './clock'
import { buildJunctions, simulateTraffic, type AmbientCar, type Junction, type Obstacle, type SlowZone } from './traffic'
import { EGO_PLATE, SCOUT_PLATE, scenarioById, type Crossing, type Marks, type ScenarioDef, type ScenarioId, type ScriptManoeuvre, type ScriptObs } from './scenarios'

export { LOOP, EGO_PLATE, SCOUT_PLATE }
export type { ScriptObs, ScriptManoeuvre }

export type AgentKind = 'car' | 'bus' | 'auto' | 'bike' | 'ped' | 'cone' | 'cow'
export interface Agent {
  id: string
  kind: AgentKind
  x: number
  z: number
  heading: number
  connected: boolean
  role?: 'ego' | 'scout' | 'ambient' | 'stalled'
  brake?: boolean // brake lights on
  blink?: -1 | 1 | 2 // indicator lit right now: -1 left, 1 right, 2 both (hazard lights)
  paint?: string
  lying?: boolean
  height?: number
  shirt?: string
}

export interface RiskZone {
  id: string
  pos: V2
  value: number
  label: string
  why: string
}

export interface World {
  data: CorridorData
  scenario: ScenarioDef
  path: Path
  path2: Path | null
  risk: RiskField
  sStart: number
  egoS: Float32Array
  scoutS: Float32Array
  script: ScriptObs[]
  manoeuvres: ScriptManoeuvre[]
  zones: RiskZone[]
  junctions: Junction[]
  traffic: AmbientCar[]
  marks: Marks
  /** your car's lane offset at time t */
  egoLane: (t: number) => number
  /** the car ahead's lane offset at time t */
  scoutLane: (t: number) => number
  /** things on the road the traffic goes round or waits for, in the route's frame */
  obstacles: Obstacle[]
  /** arc length (absolute) of the place the views centre on */
  focusS: number
  /** half the carriageway width: the kerb is about here */
  halfWidth: number
}

const DT = 0.05

function integrate(s0: number, speed: (t: number) => number) {
  const n = Math.ceil(LOOP / DT) + 1
  const out = new Float32Array(n)
  out[0] = s0
  for (let i = 1; i < n; i++) out[i] = out[i - 1] + Math.max(0, speed(i * DT)) * DT
  return out
}
function lookup(table: Float32Array, t: number) {
  const f = t / DT
  const i = Math.min(table.length - 2, Math.max(0, Math.floor(f)))
  const k = f - i
  return table[i] * (1 - k) + table[i + 1] * k
}
const ramp = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))

function rand(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Offset of someone crossing, at time t. */
export function crossingOffset(c: Crossing, t: number) {
  return c.from + (c.to - c.from) * ramp(t, c.t0, c.t1)
}

/** The overnight barricade set, in route metres from the start and lateral offsets: cones leading in,
 * water-filled barriers closing lane 1 on a diagonal, and a striped frame. One layout for drawing it,
 * for traffic to avoid it, and for the tests. */
export function barricadeItems(barricade: number): { kind: 'cone' | 'water' | 'frame'; s: number; o: number }[] {
  const out: { kind: 'cone' | 'water' | 'frame'; s: number; o: number }[] = []
  for (let i = 0; i < 5; i++) out.push({ kind: 'cone', s: barricade - 16 + i * 3.2, o: -5.6 + i * 0.5 })
  for (let i = 0; i < 4; i++) out.push({ kind: 'water', s: barricade - 1 + i * 2.1, o: -5.4 + i * 0.75 })
  out.push({ kind: 'frame', s: barricade + 7, o: -4.2 })
  return out
}

/** Everything standing or moving on the road that traffic must not drive through, as obstacles. */
function roadObstacles(sc: ScenarioDef, sStart: number, L: number, mirror: boolean): Obstacle[] {
  const m = sc.marks
  const out: Obstacle[] = []
  const fixed = (s: number, o: number, hl: number, hw: number, until = Infinity, mode: Obstacle['mode'] = 'pass') =>
    out.push({ on: 0, mode, at: (t) => (t < until ? { s: sStart + s, o, hl, hw, v: 0 } : null) })
  if (m.bus) fixed(m.bus.s, m.bus.off, 5.8, 1.28)
  m.stalled?.forEach((st) => fixed(st.s, st.off, 2.3, 1.0, st.until ?? Infinity))
  // the barricade set: one box round all of it, so cars change lane before the first cone
  if (m.barricade !== undefined) {
    const items = barricadeItems(m.barricade)
    const s0 = Math.min(...items.map((i) => i.s)) - 1
    const s1 = Math.max(...items.map((i) => i.s)) + 1.2
    const o0 = Math.min(...items.map((i) => i.o)) - 0.6
    const o1 = Math.max(...items.map((i) => i.o)) + 1.05 // the frame and barriers stand at an angle
    fixed((s0 + s1) / 2, (o0 + o1) / 2, (s1 - s0) / 2, (o1 - o0) / 2)
  }
  if (m.manhole) fixed(m.manhole.s, m.manhole.off, 0.9, 0.8)
  m.cattle?.forEach((c) => {
    const moving = c.off1 !== c.off0
    out.push({
      on: 0,
      mode: moving ? 'yield' : 'pass',
      at: (t) => {
        const k = ramp(t, c.t0, c.t1)
        const o = c.off0 + (c.off1 - c.off0) * k
        // walking across: long across the road; lying down: about square
        return { s: sStart + c.s, o, hl: moving ? 0.6 : 1.1, hw: moving ? 1.1 : 0.9, v: 0 }
      },
    })
  })
  m.crossings.forEach((c) =>
    out.push({ on: 0, mode: 'yield', at: (t) => (t > c.t0 - 2 && t < c.t1 + 3 ? { s: sStart + c.s, o: crossingOffset(c, t), hl: 0.45, hw: 0.45, v: 0 } : null) }),
  )
  if (m.wrongWay) {
    const ww = m.wrongWay
    out.push({ on: 0, mode: 'pass', at: (t) => (t >= ww.t0 ? { s: sStart + ww.s0 - ww.speed * (t - ww.t0), o: ww.off, hl: 1.0, hw: 0.45, v: -ww.speed } : null) })
  }
  ;(sc.traffic.blocks ?? []).forEach((b) => out.push({ on: 0, mode: 'queue', at: (t) => (t < b.until ? { s: sStart + b.s, o: b.lane, hl: 3, hw: 1.2, v: 0 } : null) }))
  // on a two-way road the same things stand in the way of the oncoming traffic, seen from its side
  if (mirror)
    for (const ob of [...out])
      out.push({ on: 1, mode: ob.mode, at: (t) => {
        const f = ob.at(t)
        return f ? { ...f, s: L - f.s, o: -f.o, v: -f.v } : null
      } })
  return out
}

/** Where traffic slows down: the speed breaker, standing water, a pothole or debris in the lane. */
function slowZones(sc: ScenarioDef, sStart: number, L: number, halfWidth: number, mirror: boolean): SlowZone[] {
  const m = sc.marks
  const out: SlowZone[] = []
  if (m.speedBreaker !== undefined) out.push({ on: 0, s0: sStart + m.speedBreaker - 2, s1: sStart + m.speedBreaker + 2, lo: -halfWidth - 2, hi: halfWidth + 2, v: 3.3 })
  if (m.water) out.push({ on: 0, s0: sStart + m.water.s0, s1: sStart + m.water.s1, lo: Math.min(m.water.off0, m.water.off1), hi: Math.max(m.water.off0, m.water.off1), v: 4.5 })
  if (m.pothole !== undefined) out.push({ on: 0, s0: sStart + m.pothole - 2, s1: sStart + m.pothole + 2, lo: -1.2, hi: 1.2, v: 6 })
  if (m.debris !== undefined) out.push({ on: 0, s0: sStart + m.debris - 4, s1: sStart + m.debris + 4, lo: -1.6, hi: 2.4, v: 5 })
  if (mirror) for (const z of [...out]) out.push({ on: 1, s0: L - z.s1, s1: L - z.s0, lo: -z.hi, hi: -z.lo, v: z.v })
  return out
}

const LEN: Record<string, number> = { car: 4.4, auto: 2.7, bike: 2.0 }
const HW: Record<string, number> = { car: 0.9, auto: 0.72, bike: 0.42 }

/** Indices of background cars that touch a scripted car, an obstacle or each other at any moment. */
export function trafficConflicts(
  traffic: AmbientCar[],
  L: number,
  scripted: { s: Float32Array; lane: (t: number) => number }[],
  obstacles: Obstacle[],
  twoWay: boolean,
): Set<number> {
  const bad = new Set<number>()
  const n = traffic[0]?.s.length ?? 0
  const wrap = (d: number) => ((((d + L / 2) % L) + L) % L) - L / 2
  for (let k = 0; k < n; k += 2) {
    const t = k * DT
    // everything in the route's frame
    const pos = traffic.map((a) => {
      const s = a.opposite ? L - a.s[k] : a.s[k]
      const o = a.opposite ? -a.lat[k] : a.lat[k]
      return { s, o, l: LEN[a.kind], w: HW[a.kind], opp: a.opposite }
    })
    const others: { s: number; o: number; l: number; w: number; opp: boolean | null; yieldTo: boolean }[] = []
    for (const sc of scripted) others.push({ s: sc.s[k], o: sc.lane(t), l: 4.4, w: 0.9, opp: null, yieldTo: false })
    for (const ob of obstacles) {
      if (ob.on !== 0) continue
      const f = ob.at(t)
      if (f) others.push({ s: f.s, o: f.o, l: f.hl * 2, w: f.hw, opp: null, yieldTo: true })
    }
    for (let i = 0; i < pos.length; i++) {
      const a = pos[i]
      if (a.opp && !twoWay) continue // the other carriageway: nothing scripted there
      for (const b of others) {
        if (Math.abs(wrap(a.s - b.s)) < (a.l + b.l) / 2 + 0.3 && Math.abs(a.o - b.o) < a.w + b.w + 0.05) bad.add(i)
      }
    }
    // car against car: only neighbours along the road can touch, so sort by position first
    const ids = pos.map((_, i) => i).sort((x, y) => (((pos[x].s % L) + L) % L) - (((pos[y].s % L) + L) % L))
    for (let q = 0; q < ids.length; q++)
      for (let r = 1; r < Math.min(ids.length, 8); r++) {
        const i = ids[q]
        const j = ids[(q + r) % ids.length]
        const a = pos[i]
        const b = pos[j]
        if (Math.abs(wrap(a.s - b.s)) > 12) break
        if (a.opp !== b.opp && !twoWay) continue
        if (Math.abs(wrap(a.s - b.s)) < (a.l + b.l) / 2 + 0.2 && Math.abs(a.o - b.o) < a.w + b.w) bad.add(Math.max(i, j))
      }
  }
  return bad
}

export function buildWorld(data: CorridorData, id?: ScenarioId | string): World {
  const sc = scenarioById(id)
  const path = chainRoad(data.roads, sc.route)
  let path2: Path | null = null
  if (sc.traffic.oncoming?.length) {
    // a two-way road: oncoming traffic drives the same centreline, reversed
    path2 = new Path([...path.pts].reverse())
  } else {
    try {
      const p2 = chainRoad(data.roads, sc.route, path.ids)
      if (p2.length > 400) path2 = p2
    } catch {
      path2 = null
    }
  }
  const sStart = sc.start(path.length)
  const egoS = integrate(sStart, sc.egoSpeed)
  const scoutS = integrate(sStart + sc.scout.gap, sc.scout.speed)

  const r = rand(11)
  const at = (s: number, o: number, jitter = 0): V2 => {
    const p = path.at(sStart + s, o)
    return [p.x + (r() - 0.5) * jitter, p.z + (r() - 0.5) * jitter]
  }
  const script: ScriptObs[] = []
  const manoeuvres: ScriptManoeuvre[] = []
  sc.script({
    at,
    crossingAt: (c, t) => at(c.s, crossingOffset(c, t)),
    add: (o) => script.push(o),
    swerve: (t, vehicleId, s, off) => manoeuvres.push({ at: t, key: `swerve-${manoeuvres.length}`, vehicleId, pos: at(s, off, 2), type: 'swerve' }),
    brake: (t, vehicleId, s, off) => manoeuvres.push({ at: t, key: `brake-${manoeuvres.length}`, vehicleId, pos: at(s, off, 2), type: 'harsh-brake' }),
  })

  const risk = buildRisk(
    data,
    sc.risk.map(([s, off, amp, sigma]) => ({ p: at(s, off), amp, sigma })),
  )
  const roadName = (p: V2) => {
    let best = { d: Infinity, name: '' }
    for (const rd of data.roads) {
      if (!rd.name || !['primary', 'secondary', 'tertiary', 'trunk'].includes(rd.kind)) continue
      for (const q of rd.pts) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1])
        if (d < best.d) best = { d, name: rd.name }
      }
    }
    return best.name.replace('Jogeshwari-Vikhroli Link Road', 'JVLR').replace('Jogeshwari-Vikhroli Link Turnpike', 'JVLR')
  }
  const focus = at(sc.focus, 0)
  const seen = new Set<string>()
  const zones: RiskZone[] = []
  for (const pk of risk.peaks) {
    if (zones.length === 3) break
    const near = data.points
      .filter((f) => f.kind === 'traffic_signals' || f.kind === 'bus_stop')
      .map((f) => ({ f, d: Math.hypot(f.p[0] - pk.p[0], f.p[1] - pk.p[1]) }))
      .sort((a, b) => a.d - b.d)[0]
    const atFocus = Math.hypot(pk.p[0] - focus[0], pk.p[1] - focus[1]) < 45 && !!sc.marks.bus
    const road = roadName(pk.p)
    const kindLabel = atFocus ? 'Bus stop crossing' : near && near.d < 70 && near.f.kind === 'traffic_signals' ? 'Signal junction' : 'High-risk segment'
    const label = road ? `${kindLabel}, ${road}` : kindLabel
    if (seen.has(label)) continue
    seen.add(label)
    const why = atFocus
      ? 'No zebra, footpath gap, 4 pedestrian incidents (synthetic)'
      : kindLabel === 'Signal junction'
        ? 'Turning conflicts, 6 pedestrian incidents (synthetic)'
        : 'Speed and crossings, 3 incidents (synthetic)'
    zones.push({ id: `zone-${zones.length}`, pos: pk.p, value: pk.value, label, why })
  }

  const scoutLane = typeof sc.scout.lane === 'number' ? ((v: number) => () => v)(sc.scout.lane) : sc.scout.lane
  const obstacles = roadObstacles(sc, sStart, path.length, !!sc.traffic.oncoming?.length && !!path2)

  // background traffic: the same random draw for every scenario, so car a3 is always car a3
  const rr = rand(47)
  const kinds: AmbientCar['kind'][] = ['car', 'car', 'car', 'auto', 'bike', 'car', 'bike', 'car', 'auto']
  const lanes = sc.traffic.lanes
  const oncoming = sc.traffic.oncoming ?? []
  const specs = Array.from({ length: sc.traffic.count ?? 64 }, (_, i) => {
    const s0 = rr() * 2000
    const v = 8 + rr() * 5
    const opposite = i % 2 === 1 && path2 !== null && (oncoming.length > 0 || !sc.traffic.oncoming)
    const lane = opposite && oncoming.length ? oncoming[i % oncoming.length] : lanes[i % lanes.length]
    return { s0, v: oncoming.length ? v * 0.75 : v, lane, kind: kinds[i % kinds.length], opposite }
  })
  const signals = data.points.filter((f) => f.kind === 'traffic_signals')
  const junctions = buildJunctions(signals, path, path2, [egoS, scoutS])
  const scripted = [
    { s: egoS, lane: sc.egoLane },
    { s: scoutS, lane: scoutLane },
  ]
  const twoWay = !!oncoming.length && !!path2
  const laneSets: [number[], number[]] = [lanes, oncoming.length ? oncoming : lanes]
  const roadKind = data.roads.find((rd) => rd.name && sc.route.test(rd.name))?.kind ?? 'primary'
  const slow = slowZones(sc, sStart, path.length, (ROAD_WIDTH[roadKind] ?? 12) / 2, twoWay)
  // Simulate, then look for any background car that would still touch your car, the car ahead,
  // something standing on the road, or another car. Move those elsewhere on the road and simulate
  // again; the few that still conflict are left out. Nothing on screen ever drives through anything.
  let traffic: AmbientCar[] = []
  const keep = specs.map((_, i) => i)
  const ROUNDS = 4
  for (let round = 0; round < ROUNDS; round++) {
    const run = keep.map((i) => specs[i])
    traffic = simulateTraffic(run, path, path2, junctions, scripted, LOOP, obstacles, laneSets, twoWay, slow)
    const bad = trafficConflicts(traffic, path.length, scripted, obstacles, twoWay)
    ;(globalThis as { __rounds?: string[] }).__rounds?.push(`${sc.id} r${round} bad ${bad.size}`)
    if (!bad.size) break
    if (round === ROUNDS - 1) {
      traffic = traffic.filter((_, q) => !bad.has(q))
      break
    }
    bad.forEach((q) => (specs[keep[q]].s0 += 53 + 17 * round))
  }

  const kind = data.roads.find((rd) => rd.name && sc.route.test(rd.name))?.kind ?? 'primary'
  const halfWidth = (ROAD_WIDTH[kind] ?? 12) / 2
  return { data, scenario: sc, path, path2, risk, sStart, egoS, scoutS, script, manoeuvres, zones, junctions, traffic, marks: sc.marks, egoLane: sc.egoLane, scoutLane, obstacles, focusS: sStart + sc.focus, halfWidth }
}

/** Absolute arc length of the ego car along the route. */
export function egoAbsS(w: World, t: number) {
  return lookup(w.egoS, t)
}

/** Ego distance travelled since the loop began. */
export function egoSAt(w: World, t: number) {
  return lookup(w.egoS, t) - w.sStart
}

export function egoSpeed(w: World, t: number) {
  const a = lookup(w.egoS, Math.max(0, t - 0.2))
  const b = lookup(w.egoS, Math.min(LOOP - 0.01, t + 0.2))
  return (b - a) / (Math.min(LOOP - 0.01, t + 0.2) - Math.max(0, t - 0.2))
}

/** Sensor-wave radius in metres for the X-ray sweep at time t. */
export function waveRadius(t: number) {
  const period = 8
  const k = (t % period) / period
  return 40 + 560 * (1 - Math.pow(1 - Math.min(1, k * 1.15), 3))
}

const AGENTS: Agent[] = []

export function sampleAgents(w: World, t: number): Agent[] {
  const { path, sStart, marks } = w
  AGENTS.length = 0
  // slope: sideways metres per metre along the road, so a car changing lane points where it is going
  const put = (id: string, kind: AgentKind, s: number, off: number, connected: boolean, extra: Partial<Agent> = {}, on: Path = path, turn = 0, slope = 0) => {
    const p = on.at(s, off)
    let heading = p.heading
    if (Math.abs(slope) > 1e-3) {
      const q = on.at(s + 2, off + slope * 2)
      heading = Math.atan2(q.x - p.x, q.z - p.z)
    }
    AGENTS.push({ id, kind, x: p.x, z: p.z, heading: heading + turn, connected, ...extra })
  }
  // indicators flash at 1.5 Hz: on for the first half of each cycle
  const lit = Math.floor(t * 3) % 2 === 0
  const signal = (dLat: number): Agent['blink'] => (lit && Math.abs(dLat) > 0.25 ? (dLat > 0 ? 1 : -1) : undefined)
  const laneSignal = (lane: (t: number) => number) => signal(lane(Math.min(LOOP - 0.01, t + 1.6)) - lane(t))
  const laneSlope = (lane: (t: number) => number, tab: Float32Array) => {
    const ds = lookup(tab, Math.min(LOOP - 0.01, t + 0.25)) - lookup(tab, Math.max(0, t - 0.25))
    return ds > 0.2 ? (lane(Math.min(LOOP - 0.01, t + 0.25)) - lane(Math.max(0, t - 0.25))) / ds : 0
  }
  const braking = (tab: Float32Array) => {
    const a = lookup(tab, Math.max(0, t - 0.15))
    const b = lookup(tab, t)
    const c = lookup(tab, Math.min(LOOP - 0.01, t + 0.15))
    return (c - b - (b - a)) / (0.15 * 0.15) < -1
  }
  put('ego', 'car', lookup(w.egoS, t), w.egoLane(t), true, { role: 'ego', brake: braking(w.egoS), blink: laneSignal(w.egoLane) }, path, 0, laneSlope(w.egoLane, w.egoS))
  put('scout', 'car', lookup(w.scoutS, t), w.scoutLane(t), true, { role: 'scout', brake: braking(w.scoutS), blink: laneSignal(w.scoutLane) }, path, 0, laneSlope(w.scoutLane, w.scoutS))
  if (marks.bus) put('bus', 'bus', sStart + marks.bus.s, marks.bus.off, false, { paint: marks.bus.paint })
  marks.crossings.forEach((c, i) => {
    if (t > c.t0 - 2 && t < c.t1 + 3) put(i ? `ped${i}` : 'ped', 'ped', sStart + c.s, crossingOffset(c, t), false, { height: c.height, shirt: c.shirt })
  })
  if (marks.barricade !== undefined) barricadeItems(marks.barricade).forEach((b, i) => put(`cone${i}`, 'cone', sStart + b.s, b.o, false))
  // stopped cars with their hazard lights flashing (amber, both sides)
  marks.stalled?.forEach((st, i) => (st.until ?? Infinity) > t && put(`stalled${i}`, 'car', sStart + st.s, st.off, false, { role: 'stalled', blink: lit ? 2 : undefined, paint: st.paint }, path, i % 2 ? 0.08 : -0.12))
  marks.cattle?.forEach((c, i) => {
    const k = ramp(t, c.t0, c.t1)
    const off = c.off0 + (c.off1 - c.off0) * k
    // a cow walking across faces where it is going; one lying down sits at an angle to the road
    const across = c.off1 !== c.off0 && k > 0 && k < 1
    const turn = across ? (c.off1 > c.off0 ? -Math.PI / 2 + 0.3 : Math.PI / 2 - 0.3) : 0.9 + i * 0.7
    put(`cow${i}`, 'cow', sStart + c.s, off, false, { lying: c.lying, paint: i % 2 ? '#d9d3c7' : '#8b7f72' }, path, turn)
  })
  if (marks.wrongWay) {
    const ww = marks.wrongWay
    if (t >= ww.t0) put('wrongway', 'bike', sStart + ww.s0 - ww.speed * (t - ww.t0), ww.off, false, {}, path, Math.PI)
  }
  w.traffic.forEach((a, i) => {
    const k = Math.min(a.s.length - 1, Math.round(t / DT))
    const k0 = Math.max(0, k - 3)
    const k1 = Math.min(a.s.length - 1, k + 3)
    const ds = a.s[k1] - a.s[k0]
    const slope = ds > 0.2 ? (a.lat[k1] - a.lat[k0]) / ds : 0
    // signal from 1.6 s before a lane change until it is done
    const kAhead = Math.min(a.lat.length - 1, k + 32)
    put(`a${i}`, a.kind, lookup(a.s, t), lookup(a.lat, t), i % 3 === 0, { role: 'ambient', brake: a.brake[k] === 1, blink: signal(a.lat[kAhead] - a.lat[k]) }, a.opposite && w.path2 ? w.path2 : path, 0, slope)
  })
  return AGENTS
}

/** Connected-car message arcs at time t: a burst from a nearby connected car for each live report. */
export function arcsAt(w: World, t: number): { from: string; to: string; p: number; color: 'confirmed' | 'potential' }[] {
  const bursts = w.script
    .filter((o) => o.at >= 0 && o.at < LOOP && (o.source === 'vision' || o.source === 'imu' || o.source === 'citizen') && (o.polarity ?? 1) === 1)
    .filter((o, i, all) => all.findIndex((x) => Math.abs(x.at - o.at) < 1.2) === i)
    .slice(0, 6)
    .map((o, i) => ({ t: o.at, from: o.sourceId === SCOUT_PLATE ? 'scout' : `a${(i * 3 + 3) % 45}`, color: (i >= 2 ? 'confirmed' : 'potential') as 'confirmed' | 'potential' }))
  const targets = ['ego', 'a0', 'a15', 'a21', 'a30', 'a33']
  const out: { from: string; to: string; p: number; color: 'confirmed' | 'potential' }[] = []
  for (const b of bursts) {
    const p = (t - b.t) / 1.6
    if (p < 0 || p > 1) continue
    for (const to of targets) if (to !== b.from) out.push({ from: b.from, to, p, color: b.color })
  }
  return out
}

/** A spot on the ego's route ahead, quantised so that reports from several phones land together. */
export function virtualSpotAhead(w: World, t: number, metresAhead = 160): V2 {
  const s = Math.ceil((lookup(w.egoS, t) + metresAhead) / 120) * 120
  const p = w.path.at(s, 0)
  return [p.x, p.z]
}

/** The scenario's first resident report: the one the landing page and phone follow end to end. */
export function citizenReport(w: World): ScriptObs | undefined {
  return w.script.find((o) => o.source === 'citizen' && o.at >= 0 && (o.polarity ?? 1) === 1) ?? w.script.find((o) => o.source === 'citizen')
}

/** World position of the place the views centre on. */
export function focusPoint(w: World): V2 {
  const p = w.path.at(w.focusS, 0)
  return [p.x, p.z]
}
