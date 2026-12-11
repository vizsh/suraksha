import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildWorld, egoSpeed, sampleAgents, trafficConflicts } from './scenario'
import { SCENARIOS } from './scenarios'
import { fuse } from '../engine/fusion'
import { implicitObstacles } from '../engine/implicit'
import type { CorridorData } from './corridor'
import type { Observation } from '../engine/types'

const data = JSON.parse(readFileSync('public/data/corridor.json', 'utf8')) as CorridorData

describe.each(SCENARIOS.map((s) => [s.id] as const))('scenario %s', (id) => {
  const world = buildWorld(data, id)
  it('builds on its road', () => {
    expect(world.scenario.id).toBe(id)
    expect(world.path.length).toBeGreaterThan(world.sStart + 300)
  })

  it('your car never drives through anything on the road', () => {
    const report: string[] = []
    let worst = { d: Infinity, what: '', t: 0 }
    // footprints: length along the road, width across it
    const SIZE: Record<string, [number, number]> = { car: [4.4, 1.8], bus: [11.6, 2.55], ped: [0.6, 0.6], cow: [2.1, 0.9], bike: [2.0, 0.8], cone: [2.2, 1.2] }
    for (let t = 0; t < 48; t += 0.1) {
      const agents = sampleAgents(world, t)
      const ego = agents.find((a) => a.id === 'ego')!
      const pe = world.path.project(ego.x, ego.z)
      for (const a of agents) {
        if (a.id === 'ego' || a.role === 'ambient') continue
        const pa = world.path.project(a.x, a.z)
        const [l, w] = SIZE[a.kind] ?? SIZE.car
        // a cow crossing the road is long across it, not along it
        const along = Math.abs(pa.s - pe.s) - (l + 4.4) / 2
        const across = Math.abs(pa.offset - pe.offset) - (w + 1.8) / 2
        const gap = Math.max(along, across)
        if (gap < worst.d) worst = { d: gap, what: a.id, t: +t.toFixed(1) }
      }
    }
    report.push(`${id}: closest margin ${worst.d.toFixed(2)} m to ${worst.what} at ${worst.t}s`)
    console.log(report.join('\n'))
    expect(worst.d).toBeGreaterThan(0)
  })

  it('no swerve or braking cluster is left as an unknown obstacle beside a named hazard', () => {
    for (let t = 0; t < 48; t += 1) {
      const obs: Observation[] = world.script.filter((o) => o.at <= t).map(({ at, key, ...o }) => ({ ...o, id: key, t: at * 1000 }))
      const man = world.manoeuvres.filter((m) => m.at <= t).map((m) => ({ id: m.key, t: m.at * 1000, vehicleId: m.vehicleId, pos: m.pos, type: m.type }))
      const threats = fuse([...obs, ...implicitObstacles(man, t * 1000)], t * 1000).filter((th) => th.state !== 'faded' && th.state !== 'resolved')
      for (const u of threats.filter((th) => th.kind === 'unknown'))
        for (const n of threats.filter((th) => th.kind !== 'unknown')) {
          const d = Math.hypot(u.pos[0] - n.pos[0], u.pos[1] - n.pos[1])
          expect(d, `${id} t=${t}: unknown obstacle ${d.toFixed(0)} m from ${n.kind}`).toBeGreaterThan(30)
        }
    }
  })

  it('every hazard it describes is confirmed by the network at some point', () => {
    const kinds = [...new Set(world.script.filter((o) => (o.polarity ?? 1) === 1 && !o.resolve).map((o) => o.kind))]
    const seen = new Set<string>()
    for (let t = 0; t < 48; t += 1) {
      const obs: Observation[] = world.script.filter((o) => o.at <= t).map(({ at, key, ...o }) => ({ ...o, id: key, t: at * 1000 }))
      const man = world.manoeuvres.filter((m) => m.at <= t).map((m) => ({ id: m.key, t: m.at * 1000, vehicleId: m.vehicleId, pos: m.pos, type: m.type }))
      for (const th of fuse([...obs, ...implicitObstacles(man, t * 1000)], t * 1000)) if (th.state === 'confirmed') seen.add(th.kind)
    }
    console.log(`${id}: confirmed ${[...seen].join(', ')}`)
    for (const k of kinds) expect(seen.has(k), `${k} never confirmed`).toBe(true)
  })

  it('no background car touches a scripted car, anything on the road, or another car', () => {
    const scripted = [{ s: world.egoS, lane: world.egoLane }, { s: world.scoutS, lane: world.scoutLane }]
    const twoWay = !!world.scenario.traffic.oncoming?.length && !!world.path2
    const bad = trafficConflicts(world.traffic, world.path.length, scripted, world.obstacles, twoWay)
    expect([...bad], `${id}: background cars in conflict`).toEqual([])
    // and nearly all the traffic is still there
    expect(world.traffic.length).toBeGreaterThan((world.scenario.traffic.count ?? 64) * 0.8)
  })

  it('the car ahead never drives through anything on the road', () => {
    const SIZE: Record<string, [number, number]> = { car: [4.4, 1.8], bus: [11.6, 2.55], ped: [0.6, 0.6], cow: [2.1, 0.9], bike: [2.0, 0.8], cone: [2.2, 1.2] }
    for (let t = 0; t < 48; t += 0.1) {
      const agents = sampleAgents(world, t)
      const sc = agents.find((a) => a.id === 'scout')!
      const ps = world.path.project(sc.x, sc.z)
      for (const a of agents) {
        if (a.id === 'scout' || a.id === 'ego' || a.role === 'ambient') continue
        const pa = world.path.project(a.x, a.z)
        const [l, w] = SIZE[a.kind] ?? SIZE.car
        const along = Math.abs(pa.s - ps.s) - (l + 4.4) / 2
        const across = Math.abs(pa.offset - ps.offset) - (w + 1.8) / 2
        expect(Math.max(along, across), `${id} t=${t.toFixed(1)}: car ahead into ${a.id}`).toBeGreaterThan(0)
      }
    }
  })

  it('cars point where they are going while changing lane', () => {
    let turned = false
    for (let t = 0; t < 48; t += 0.5)
      for (const a of sampleAgents(world, t)) {
        if (a.kind === 'ped' || a.kind === 'cow' || a.id === 'wrongway' || a.role === 'stalled') continue
        const p = world.path.project(a.x, a.z)
        const road = (a.id.startsWith('a') && world.traffic[+a.id.slice(1)]?.opposite && world.path2 ? world.path2 : world.path).at(p.s, 0).heading
        const d = Math.abs(Math.atan2(Math.sin(a.heading - road), Math.cos(a.heading - road)))
        if (d > 0.02 && d < 0.5) turned = true
      }
    expect(turned || id === 'asm-monsoon').toBe(true)
  })

  it('your car follows the advice on the windshield, and is advised before every lane change', () => {
    const advice = world.scenario.advice
    const lane = world.egoLane
    // lane changes: stretches where the lane offset keeps moving, from where it starts to where it settles
    const moves: { t0: number; t1: number; dir: 'left' | 'right' }[] = []
    let start: number | null = null
    let from = lane(0)
    for (let t = 0.1; t < 48; t += 0.1) {
      const moving = Math.abs(lane(t) - lane(t - 0.1)) > 1e-3
      if (moving && start === null) {
        start = t - 0.1
        from = lane(start)
      }
      if (!moving && start !== null) {
        if (Math.abs(lane(t) - from) > 1.5) moves.push({ t0: start, t1: t, dir: lane(t) > from ? 'right' : 'left' })
        start = null
      }
    }
    for (const m of moves) {
      const told = advice.find((a) => a.toward === m.dir && a.t0 <= m.t0 && a.t1 > m.t0)
      expect(told, `${id}: lane change ${m.dir} at ${m.t0.toFixed(1)} s has no ${m.dir} advice on the windshield`).toBeTruthy()
    }
    for (const a of advice) {
      if (a.toward === 'left' || a.toward === 'right') {
        const done = moves.find((m) => m.dir === a.toward && m.t0 >= a.t0 - 0.05 && m.t0 < a.t1)
        expect(done, `${id}: "${a.text}" says ${a.toward}, but your car does not change lane that way`).toBeTruthy()
      }
      if (a.toward === 'stay') {
        expect(moves.some((m) => m.t0 < a.t1 && m.t1 > a.t0), `${id}: "${a.text}" says keep the lane, but your car changes lane`).toBe(false)
      }
      if (a.toward === 'stop') {
        let slowest = Infinity
        for (let t = a.t0; t < a.t1; t += 0.1) slowest = Math.min(slowest, egoSpeed(world, t))
        expect(slowest, `${id}: "${a.text}" says stop`).toBeLessThan(0.6)
      }
      if (a.toward === 'slow') {
        const v0 = egoSpeed(world, a.t0)
        let slowest = Infinity
        for (let t = a.t0; t < a.t1 + 2; t += 0.1) slowest = Math.min(slowest, egoSpeed(world, t))
        expect(slowest, `${id}: "${a.text}" says slow down`).toBeLessThan(v0 * 0.7)
      }
    }
  })
})
