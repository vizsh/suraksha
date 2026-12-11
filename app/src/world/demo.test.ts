import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildWorld } from './scenario'
import type { CorridorData } from './corridor'
import { STORY_SCENARIO } from './howItWorks'
import { BEATS, CHAPTERS, firstBeatOf } from './demoScript'
import { useDemo } from './demo'
import { useSim } from './store'
import { useAtmos } from './atmos'
import { currentScenario, setScenario, simTime } from './clock'
import { scenarioById } from './scenarios'

const data = JSON.parse(readFileSync('public/data/corridor.json', 'utf8')) as CorridorData
const storyWorld = buildWorld(data, STORY_SCENARIO)
const s = () => useDemo.getState()

/** Start the walkthrough muted (captions set the pace) and hand it the story's world, as the live store would. */
function begin() {
  useSim.setState({ world: null })
  useDemo.setState({ muted: true })
  s().start()
  expect(s().loading).toBe(true)
  expect(scenarioById(currentScenario()).id).toBe(STORY_SCENARIO)
  useSim.setState({ world: storyWorld })
  vi.advanceTimersByTime(100)
  expect(s().loading).toBe(false)
  expect(s().facts).not.toBeNull()
}

describe('How it works: the director', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] })
  })
  afterEach(() => {
    s().stop()
    vi.useRealTimers()
  })

  it('plays every beat in order on its own, holding and playing the story where each beat says', () => {
    begin()
    const f = s().facts!
    const seen: number[] = [s().index]
    const starts: Record<number, number> = { [s().index]: simTime() }
    const furthest: Record<number, number> = {}
    let ms = 0
    while (!s().done && ms < 900_000) {
      vi.advanceTimersByTime(100)
      ms += 100
      const i = s().index
      if (seen[seen.length - 1] !== i) {
        seen.push(i)
        starts[i] = simTime()
      }
      furthest[i] = Math.max(furthest[i] ?? 0, simTime())
    }
    expect(s().done).toBe(true)
    expect(seen).toEqual(BEATS.map((_, i) => i))
    for (const [i, b] of BEATS.entries()) {
      const tm = b.time(f)
      if ('hold' in tm) {
        expect(starts[i], b.id).toBeCloseTo(tm.hold, 1)
        expect(furthest[i], b.id).toBeCloseTo(tm.hold, 1)
      } else {
        expect(starts[i], b.id).toBeLessThan(tm.play[0] + 0.25)
        expect(furthest[i], b.id).toBeGreaterThan(tm.play[1] - 0.05)
        expect(furthest[i], b.id).toBeLessThan(tm.play[1] + 0.05)
      }
    }
    // with the voice off the captions set the pace: a few minutes, not seconds, and never stuck
    expect(ms / 1000).toBeGreaterThan(150)
    expect(ms / 1000).toBeLessThan(420)
  })

  it('skips, goes back, pauses and resumes', () => {
    begin()
    s().next()
    expect(s().index).toBe(firstBeatOf(1))
    // at the start of a chapter, back goes to the chapter before
    s().back()
    expect(s().index).toBe(firstBeatOf(0))
    // a moment into a chapter, back restarts it
    s().goChapter(2)
    vi.advanceTimersByTime(3000)
    s().back()
    expect(s().index).toBe(firstBeatOf(2))
    // paused, nothing moves: not the beat, not the story
    s().togglePause()
    const i = s().index
    const t = simTime()
    vi.advanceTimersByTime(60_000)
    expect(s().index).toBe(i)
    expect(simTime()).toBeCloseTo(t, 3)
    // resuming starts the same beat again
    s().togglePause()
    expect(s().paused).toBe(false)
    expect(s().index).toBe(i)
    // skipping past the last chapter ends the walkthrough
    s().goChapter(CHAPTERS.length - 1)
    s().next()
    expect(s().done).toBe(true)
  })

  it('leaves the twin as it found it', () => {
    setScenario('asm-monsoon')
    useSim.getState().setXray(false)
    useAtmos.getState().setLidar(true)
    useAtmos.getState().setHeat(true)
    begin()
    expect(useSim.getState().xray).toBe(true)
    expect(useAtmos.getState().lidar).toBe(false)
    expect(useAtmos.getState().heat).toBe(false)
    s().stop()
    expect(s().on).toBe(false)
    expect(currentScenario()).toBe('asm-monsoon')
    expect(useSim.getState().xray).toBe(false)
    expect(useAtmos.getState().lidar).toBe(true)
    expect(useAtmos.getState().heat).toBe(true)
  })
})
