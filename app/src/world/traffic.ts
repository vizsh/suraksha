// Traffic signals and background traffic.
// The map has 12 signalised junctions (OSM highway=traffic_signals). Those on JVLR get a stop line
// on each carriageway and a fixed-time cycle; the cycle is offset per junction so that the two
// scripted cars (yours and the car ahead) always meet green: the story's timing never changes.
// Background cars are simulated once per world with a car-following model (IDM): they slow for
// the car in front, stop at red, queue, and pull away on green. Their positions are stored as
// tables, so drawing a frame is a lookup, as for the scripted cars.
import type { Path, V2 } from './corridor'

export const CYCLE = 24 // seconds; divides the 48 s loop, so the loop stays seamless
export const MAIN_GREEN = 13
export const MAIN_AMBER = 3 // then red until the end of the cycle
export const CROSS_FROM = 16.5 // cross-street green after an all-red half second
export const CROSS_AMBER = 23
const STOP_BACK = 9 // stop line, metres before the junction centre
export const DT = 0.05

export type Light = 'green' | 'amber' | 'red'

export interface Junction {
  id: string
  p: V2
  /** arc length of the junction centre on each carriageway, if it is on JVLR */
  sPath: number | null
  sPath2: number | null
  offset: number // seconds added to t before taking the cycle phase
}

export interface AmbientCar {
  kind: 'car' | 'auto' | 'bike'
  lane: number
  opposite: boolean
  s: Float32Array // arc length per DT step over the loop
  brake: Uint8Array // 1 while braking or held at a stop
  lat: Float32Array // lateral offset per DT step: changes while going round something
}

export function phase(j: Junction, t: number) {
  return (((t + j.offset) % CYCLE) + CYCLE) % CYCLE
}

/** Light shown to traffic on JVLR (main) or on the cross street. */
export function lightAt(j: Junction, t: number, approach: 'main' | 'cross'): Light {
  const p = phase(j, t)
  if (approach === 'main') return p < MAIN_GREEN ? 'green' : p < MAIN_GREEN + MAIN_AMBER ? 'amber' : 'red'
  return p >= CROSS_FROM && p < CROSS_AMBER ? 'green' : p >= CROSS_AMBER ? 'amber' : 'red'
}

export function stopLine(s: number) {
  return s - STOP_BACK
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

function crossings(table: Float32Array, s: number) {
  const out: number[] = []
  for (let i = 1; i < table.length; i++) if (table[i - 1] < s && table[i] >= s) out.push(i * DT)
  return out
}

/** OSM tags each signal head as its own node; one junction usually has two to four. */
function cluster(signals: { id: number; p: V2 }[], radius = 45) {
  const groups: { id: number; p: V2; n: number }[] = []
  for (const sg of signals) {
    const g = groups.find((q) => Math.hypot(q.p[0] - sg.p[0], q.p[1] - sg.p[1]) < radius)
    if (g) {
      g.p = [(g.p[0] * g.n + sg.p[0]) / (g.n + 1), (g.p[1] * g.n + sg.p[1]) / (g.n + 1)]
      g.n++
    } else groups.push({ id: sg.id, p: [sg.p[0], sg.p[1]], n: 1 })
  }
  return groups
}

/** Junctions, with cycle offsets chosen so the scripted cars cross JVLR junctions in mid-green. */
export function buildJunctions(signals: { id: number; p: V2 }[], path: Path, path2: Path | null, scripted: Float32Array[]): Junction[] {
  return cluster(signals).map((sg) => {
    const a = path.project(sg.p[0], sg.p[1])
    const b = path2?.project(sg.p[0], sg.p[1])
    const sPath = a.dist < 30 ? a.s : null
    const sPath2 = b && b.dist < 30 ? b.s : null
    const j: Junction = { id: `sig-${sg.id}`, p: sg.p, sPath, sPath2, offset: hash(`sig-${sg.id}`) * CYCLE }
    if (sPath !== null) {
      const times = scripted.flatMap((tab) => crossings(tab, stopLine(sPath)))
      if (times.length) {
        // mid-green: at least 6 s after green starts (queues have pulled away), 1 s before amber
        let best = { off: j.offset, score: -Infinity }
        for (let off = 0; off < CYCLE; off += 0.25) {
          const score = Math.min(...times.map((t) => {
            const p = (((t + off) % CYCLE) + CYCLE) % CYCLE
            return Math.min(p - 6, MAIN_GREEN - 1 - p)
          }))
          if (score > best.score) best = { off, score }
        }
        j.offset = best.off
      }
    }
    return j
  })
}

interface Spec {
  s0: number
  v: number
  lane: number
  kind: AmbientCar['kind']
  opposite: boolean
}

/** Something on the road the background traffic must not drive through, in the frame of one path. */
export interface Obstacle {
  /** where it is at time t (arc length, lateral offset), with half length and half width; null when absent */
  at: (t: number) => { s: number; o: number; hl: number; hw: number; v: number } | null
  /** 'pass': stopped for a while, cars change lane round it; 'yield': a person or animal crossing, cars
   * wait; 'queue': a closed lane cars queue behind (the crash, until police clear it) */
  mode: 'pass' | 'yield' | 'queue'
  /** which carriageway it is on: 0 = the route, 1 = the other one */
  on: 0 | 1
}

/** A stretch where cars slow down: over a speed breaker, through water, past a pothole in the lane. */
export interface SlowZone {
  on: 0 | 1
  s0: number
  s1: number
  /** lateral band it covers */
  lo: number
  hi: number
  /** speed to keep inside it, m/s */
  v: number
}

const LENGTH: Record<AmbientCar['kind'], number> = { car: 4.4, auto: 2.7, bike: 2.0 }
const HALF_W: Record<AmbientCar['kind'], number> = { car: 0.9, auto: 0.72, bike: 0.42 }
const CLEAR = 0.3 // lateral clearance kept from anything beside or ahead, metres

/** Simulate the background traffic for one loop. Scripted cars are leaders the others react to. */
export function simulateTraffic(
  specs: Spec[],
  path: Path,
  path2: Path | null,
  junctions: Junction[],
  /** the scripted cars (yours and the car ahead): they never yield; `on` is their carriageway */
  scripted: { s: Float32Array; lane: (t: number) => number }[],
  loop: number,
  obstacles: Obstacle[] = [],
  /** lanes on each carriageway, as offsets: where a car may move to go round something */
  laneSets: [number[], number[]] = [[-3.5, 0, 3.5], [-3.5, 0, 3.5]],
  /** a two-way road: path2 is the route reversed, so the scripted cars can be seen head-on from it */
  twoWay = false,
  slow: SlowZone[] = [],
): AmbientCar[] {
  const n = Math.ceil(loop / DT) + 1
  const WARM = 30 // seconds simulated before the loop starts, so queues are already formed
  const cars = specs.map((sp) => {
    const p = sp.opposite && path2 ? path2 : path
    return { ...sp, v0: sp.v, p, on: (p === path ? 0 : 1) as 0 | 1, s: sp.s0 - sp.v * WARM, v: sp.v, lat: sp.lane, home: sp.lane, target: sp.lane, len: LENGTH[sp.kind], hw: HALF_W[sp.kind] }
  })
  const out: AmbientCar[] = specs.map((sp) => ({ kind: sp.kind, lane: sp.lane, opposite: sp.opposite && !!path2, s: new Float32Array(n), brake: new Uint8Array(n), lat: new Float32Array(n) }))
  const stops = (p: Path) =>
    junctions.flatMap((j) => {
      const s = p === path ? j.sPath : j.sPath2
      return s === null ? [] : [{ j, line: stopLine(s) }]
    })
  const stopsOf = new Map<Path, { j: Junction; line: number }[]>([[path, stops(path)]])
  if (path2) stopsOf.set(path2, stops(path2))

  const ahead = (from: number, to: number, L: number) => (((to - from) % L) + L) % L
  // IDM parameters, tuned for Mumbai arterial traffic
  const A = 1.6
  const B = 3
  const GAP = 2.2
  const HEAD = 1.1
  const SHIFT = 1.1 // m/s sideways while changing lane

  const order: [number[], number[]] = [cars.flatMap((c, i) => (c.on === 0 ? [i] : [])), cars.flatMap((c, i) => (c.on === 1 ? [i] : []))]
  const rank = new Int32Array(cars.length)
  const nextV = new Float64Array(cars.length)
  const nextA = new Float64Array(cars.length)
  const overlap = (o1: number, h1: number, o2: number, h2: number) => Math.abs(o1 - o2) < h1 + h2 + CLEAR

  const steps = Math.round((loop + WARM) / DT)
  for (let k = 0; k <= steps; k++) {
    const t = k * DT - WARM
    const idx = Math.round(t / DT)
    const tc = Math.max(0, t) // obstacles and scripted cars before the loop: as at its start
    const step = Math.min(scripted[0].s.length - 2, Math.round(tc / DT))
    // obstacles where they are now, and where people and animals will be over the next 2.5 s
    const obsNow = obstacles.map((ob) => {
      const now = ob.at(tc)
      if (!now) return null
      if (ob.mode !== 'yield') return { ...now, lo: now.o - now.hw, hi: now.o + now.hw }
      let lo = now.o - now.hw
      let hi = now.o + now.hw
      for (let dt = 0.5; dt <= 2.5; dt += 0.5) {
        const f = ob.at(tc + dt)
        if (f) {
          lo = Math.min(lo, f.o - f.hw)
          hi = Math.max(hi, f.o + f.hw)
        }
      }
      return { ...now, lo, hi }
    })
    // cars on each carriageway sorted by position along it
    for (const on of [0, 1] as const) {
      const ids = order[on]
      const L = on === 0 ? path.length : (path2 ?? path).length
      const pos = (j: number) => ((cars[j].s % L) + L) % L
      ids.sort((x, y) => pos(x) - pos(y))
      ids.forEach((j, q) => (rank[j] = q))
    }
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]
      const L = c.p.length
      let gap = Infinity
      let vLead = c.v0
      const lead = (d: number, v: number) => {
        if (d < gap) {
          gap = d
          vLead = v
        }
      }
      // other background cars on this carriageway that overlap sideways: walk forward through the
      // cars sorted by position until 150 m ahead
      const ord = order[c.on]
      const me = rank[i]
      for (let q = 1; q < ord.length; q++) {
        const j = ord[(me + q) % ord.length]
        const o = cars[j]
        const d = ahead(c.s, o.s, L)
        if (d > 150) break
        if (overlap(c.lat, c.hw, o.lat, o.hw)) lead(d - (c.len + o.len) / 2, o.v)
      }
      // the scripted cars, which never yield (seen head-on from the other side of a two-way road)
      if (t >= 0) {
        for (const sc of scripted) {
          const sNow = sc.s[step]
          const vs = (sc.s[step + 1] - sNow) / DT
          if (c.on === 0) {
            if (!overlap(c.lat, c.hw, sc.lane(t), 0.9)) continue
            const d = ahead(c.s, sNow, L)
            if (d < 200) lead(d - (c.len + 4.4) / 2, vs)
          } else if (twoWay) {
            if (!overlap(c.lat, c.hw, -sc.lane(t), 0.9)) continue
            const d = ahead(c.s, L - sNow, L)
            if (d < 200) lead(d - (c.len + 4.4) / 2, -vs)
          }
        }
      }
      // obstacles: wait behind them, or go round the ones that will stay a while
      let blocking: { s: number; hl: number } | null = null
      obstacles.forEach((ob, q) => {
        const now = obsNow[q]
        if (!now || ob.on !== c.on) return
        const d = ahead(c.s, now.s, L) - now.hl - c.len / 2
        if (d > 160 || d < -now.hl * 2 - c.len) return
        const beside = Math.abs(c.lat - (now.lo + now.hi) / 2) < c.hw + (now.hi - now.lo) / 2 + CLEAR
        if (!beside) return
        if (ob.mode === 'yield') lead(Math.max(0.1, d - 1.5), 0)
        else lead(Math.max(0.1, d), now.v)
        if (ob.mode === 'pass' && d < 70) blocking = { s: now.s, hl: now.hl }
      })
      // lane change: round something that will stay, when the next lane is clear; back home after
      const lanes = laneSets[c.on]
      const freeAt = (lane: number, sFrom: number, sTo: number, obsTo = sTo) =>
        cars.every((o, j) => j === i || o.p !== c.p || !overlap(lane, c.hw, o.lat, o.hw) || (() => {
          const d = ahead(c.s, o.s, L)
          const rel = d > L / 2 ? d - L : d
          // a car coming up behind needs room to slow down for us
          const behindRoom = sFrom - Math.max(0, o.v - c.v) * 1.5
          return rel < behindRoom || rel > sTo
        })()) &&
        (c.on !== 0 || t < 0 || scripted.every((sc) => {
          if (!overlap(lane, c.hw, sc.lane(t), 0.9) && !overlap(lane, c.hw, sc.lane(Math.min(loop - 0.01, t + 3)), 0.9)) return true
          const d = ahead(c.s, sc.s[step], L)
          const rel = d > L / 2 ? d - L : d
          return rel < sFrom - 12 || rel > sTo
        })) &&
        obstacles.every((ob, q) => {
          const now = obsNow[q]
          if (!now || ob.on !== c.on) return true
          if (Math.abs(lane - (now.lo + now.hi) / 2) >= c.hw + (now.hi - now.lo) / 2 + CLEAR) return true
          const d = ahead(c.s, now.s, L)
          const rel = d > L / 2 ? d - L : d
          return rel < sFrom - now.hl || rel > obsTo + now.hl
        })
      // make way: a faster car coming up behind in this lane (yours or the car ahead, which never
      // slow down for background traffic) gets the lane
      if (!blocking && c.on === 0 && t >= 0)
        for (const sc of scripted) {
          if (!overlap(c.lat, c.hw, sc.lane(t), 0.9) && !overlap(c.lat, c.hw, sc.lane(Math.min(loop - 0.01, t + 2)), 0.9)) continue
          const behind = ahead(sc.s[step], c.s, L)
          const vs = (sc.s[step + 1] - sc.s[step]) / DT
          if (behind < 45 && vs > c.v - 0.3) blocking = { s: c.s, hl: 0 }
        }
      const b = blocking as { s: number; hl: number } | null
      if (b && c.target === c.lat) {
        const alt = lanes.filter((l) => Math.abs(l - c.lat) > 1).sort((x, y) => Math.abs(x - c.lat) - Math.abs(y - c.lat) || y - x)
        const pick = alt.find((l) => Math.abs(l - c.lat) < 4.6 && freeAt(l, -9, 22, 70))
        if (pick !== undefined) c.target = pick
      } else if (!b && c.target !== c.home && c.lat === c.target && freeAt(c.home, -9, 22, 45)) {
        c.target = c.home
      }
      // red or amber ahead: a stopped car at the stop line, unless too close to stop safely
      for (const st of stopsOf.get(c.p) ?? []) {
        const d = ahead(c.s, st.line, L)
        if (d > 90) continue
        const light = lightAt(st.j, t, 'main')
        if (light === 'green') continue
        if (light === 'amber' && d < (c.v * c.v) / (2 * B) + 1) continue
        lead(Math.max(0.1, d), 0)
      }
      // slow zones: ease down beforehand at a comfortable 1.8 m/s², hold the speed through them
      let v0 = c.v0
      for (const z of slow) {
        if (z.on !== c.on || c.lat + c.hw < z.lo || c.lat - c.hw > z.hi) continue
        const into = ahead(z.s0, c.s, L)
        const limit = into <= z.s1 - z.s0 ? z.v : (() => {
          const d = ahead(c.s, z.s0, L) - c.len / 2
          return d < 90 ? Math.sqrt(z.v * z.v + 2 * 1.8 * Math.max(0, d)) : Infinity
        })()
        v0 = Math.min(v0, limit)
      }
      const sStar = GAP + c.v * HEAD + (c.v * (c.v - vLead)) / (2 * Math.sqrt(A * B))
      const r = c.v / Math.max(0.5, v0)
      let a = A * (1 - r * r * r * r - (gap === Infinity ? 0 : (Math.max(0, sStar) / Math.max(0.1, gap)) ** 2))
      a = Math.max(-9, Math.min(A, a))
      nextV[i] = Math.max(0, c.v + a * DT)
      nextA[i] = a
    }
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]
      c.v = nextV[i]
      c.s += nextV[i] * DT
      const dl = c.target - c.lat
      c.lat = Math.abs(dl) <= SHIFT * DT ? c.target : c.lat + Math.sign(dl) * SHIFT * DT
      if (t >= -DT / 2 && idx >= 0 && idx < n) {
        out[i].s[idx] = c.s
        out[i].lat[idx] = c.lat
        out[i].brake[idx] = nextA[i] < -1 || nextV[i] < 0.4 ? 1 : 0
      }
    }
  }
  return out
}
