import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildWorld, LOOP, sampleAgents } from './scenario'
import { DT, lightAt, stopLine } from './traffic'
import type { CorridorData } from './corridor'

const t0 = performance.now()
const world = buildWorld(JSON.parse(readFileSync('public/data/corridor.json', 'utf8')) as CorridorData)
const buildMs = performance.now() - t0
const onJVLR = world.junctions.filter((j) => j.sPath !== null)

describe('signals and background traffic', () => {
  it('builds quickly enough for page load', () => {
    console.log(`buildWorld ${buildMs.toFixed(0)} ms, ${world.junctions.length} signals, ${onJVLR.length} on JVLR`)
    expect(buildMs).toBeLessThan(1500)
    expect(onJVLR.length).toBeGreaterThan(0)
  })

  it('your car and the car ahead always cross JVLR junctions on green', () => {
    for (const tab of [world.egoS, world.scoutS]) {
      for (const j of onJVLR) {
        const line = stopLine(j.sPath!)
        for (let i = 1; i < tab.length; i++) {
          if (tab[i - 1] < line && tab[i] >= line) expect(lightAt(j, i * DT, 'main')).toBe('green')
        }
      }
    }
  })

  it('no background car runs a red light', () => {
    for (const car of world.traffic) {
      if (car.opposite) continue
      for (const j of onJVLR) {
        const line = stopLine(j.sPath!)
        for (let i = 1; i < car.s.length; i++) {
          if (car.s[i - 1] < line && car.s[i] >= line) expect(lightAt(j, i * DT, 'main')).not.toBe('red')
        }
      }
    }
  })

  it('some cars queue at red and pull away later', () => {
    const stopped = world.traffic.filter((c) => {
      let held = 0
      for (let i = 1; i < c.s.length; i++) if (c.s[i] - c.s[i - 1] < 0.02) held++
      return held * DT > 2 && c.s[c.s.length - 1] - c.s[0] > 50
    })
    expect(stopped.length).toBeGreaterThanOrEqual(2)
  })

  it('cars in one lane never drive through each other', () => {
    let worst = Infinity
    const n = world.traffic[0].s.length
    for (let i = 0; i < n; i += 4) {
      for (let a = 0; a < world.traffic.length; a++)
        for (let b = a + 1; b < world.traffic.length; b++) {
          const A = world.traffic[a]
          const B = world.traffic[b]
          // cars side by side (in the same lane right now, including while changing lane)
          if (A.opposite !== B.opposite || Math.abs(A.lat[i] - B.lat[i]) > 1.9) continue
          const L = (A.opposite ? world.path2! : world.path).length
          const len = { car: 4.4, auto: 2.7, bike: 2.0 }
          const d = Math.abs(((A.s[i] - B.s[i]) % L + L + L / 2) % L - L / 2) - (len[A.kind] + len[B.kind]) / 2
          worst = Math.min(worst, d)
        }
    }
    console.log('closest same-lane spacing', worst.toFixed(2), 'm, loop', LOOP)
    expect(worst).toBeGreaterThan(0.3) // bumper to bumper, never overlapping
  })
})

describe('traffic slows where it should, and signals', () => {
  const data = JSON.parse(readFileSync('public/data/corridor.json', 'utf8')) as CorridorData

  it('slows to a crawl over the unpainted speed breaker (school run)', () => {
    const w = buildWorld(data, 'orchard-school')
    const fwd = w.sStart + w.marks.speedBreaker!
    let crossings = 0
    for (const c of w.traffic) {
      // oncoming cars run on the route reversed: the breaker is at L - s for them
      const at = c.opposite ? w.path.length - fwd : fwd
      for (let i = 1; i < c.s.length; i++) {
        if (c.s[i - 1] < at && c.s[i] >= at) {
          crossings++
          expect((c.s[i] - c.s[i - 1]) / DT, 'speed over the breaker').toBeLessThan(4.5)
        }
      }
    }
    expect(crossings).toBeGreaterThan(0)
  })

  it('eases off through standing water (monsoon)', () => {
    const w = buildWorld(data, 'asm-monsoon')
    const mid = w.sStart + (w.marks.water!.s0 + w.marks.water!.s1) / 2
    let checked = 0
    for (const c of w.traffic) {
      if (c.lat[0] > Math.max(w.marks.water!.off0, w.marks.water!.off1)) continue
      for (let i = 1; i < c.s.length; i++)
        if (c.s[i - 1] < mid && c.s[i] >= mid) {
          checked++
          expect((c.s[i] - c.s[i - 1]) / DT, 'speed in the water').toBeLessThan(6)
        }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('cars signal before they change lane', () => {
    const w = buildWorld(data, 'jvlr-night')
    let signalled = 0
    for (let t = 0; t < 47; t += 0.1) for (const a of sampleAgents(w, t)) if (a.role === 'ambient' && (a.blink === 1 || a.blink === -1)) signalled++
    expect(signalled).toBeGreaterThan(10)
  })
})
