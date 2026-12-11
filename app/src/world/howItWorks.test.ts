import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildWorld } from './scenario'
import { noisyOr, payloadBytes, reportPayload, storyFacts, STORY_SCENARIO } from './howItWorks'
import type { CorridorData } from './corridor'

const data = JSON.parse(readFileSync('public/data/corridor.json', 'utf8')) as CorridorData
const world = buildWorld(data, STORY_SCENARIO)
const f = storyFacts(world)!

describe('How it works: the story facts come from the engine', () => {
  it('finds the three reports the story follows', () => {
    expect(f).not.toBeNull()
    expect(f.kind).toBe('pedestrian')
    expect(f.first.sourceId).not.toBe(f.second.sourceId)
    expect(f.first.at).toBeLessThan(f.second.at)
    expect(f.second.at).toBeLessThan(f.own.at)
    console.log(
      JSON.stringify(
        {
          first: [f.first.at, f.first.who, f.first.conf],
          second: [f.second.at, f.second.who, f.second.conf],
          own: [f.own.at, f.own.who],
          atFirst: { state: f.atFirst.state, conf: f.atFirst.confidence, w: f.atFirst.sources.map((s) => [s.who, s.weight.toFixed(3), s.fade.toFixed(3)]) },
          atSecond: { state: f.atSecond.state, conf: f.atSecond.confidence, w: f.atSecond.sources.map((s) => [s.who, s.weight.toFixed(3), s.fade.toFixed(3)]) },
          egoFirst: f.egoFirst,
          egoSecond: f.egoSecond,
          egoOwn: f.egoOwn,
          lead: f.lead,
          s: f.s,
          offset: f.offset,
          latlon: [f.lat, f.lon],
          area: f.area,
          payload: reportPayload(f, world),
          bytes: payloadBytes(reportPayload(f, world)),
        },
        null,
        1,
      ),
    )
  })

  it('one source makes it possible; a second independent source confirms it', () => {
    expect(f.atFirst.sources).toHaveLength(1)
    expect(f.atFirst.state).toBe('potential')
    expect(f.atSecond.sources).toHaveLength(2)
    expect(f.atSecond.state).toBe('confirmed')
  })

  it('the fusion arithmetic shown on screen equals the engine result', () => {
    for (const at of [f.atFirst, f.atSecond]) expect(noisyOr(at.sources.map((s) => s.weight))).toBeCloseTo(at.confidence, 6)
  })

  it('your car is warned before its own camera can see the person', () => {
    expect(f.lead).toBeGreaterThan(3)
    expect(f.egoFirst.tier).not.toBeNull()
    expect(f.egoSecond.tier).toBe('critical')
    expect(f.egoSecond.ahead).toBeGreaterThan(0)
    expect(f.area.find((c) => c.id === 'ego')?.verdict).toBe('warn')
    // cars that have already passed it are not told
    for (const c of f.area.filter((x) => x.ahead < -5)) expect(c.verdict).toBe('past')
  })

  it('the report that leaves the car is small', () => {
    expect(payloadBytes(reportPayload(f, world))).toBeLessThan(350)
  })
})
