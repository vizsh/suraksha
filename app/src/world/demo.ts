// The director for "How it works": plays the walkthrough beat by beat over the live prototype.
// Each beat holds the shared clock at a second, or plays a stretch of the story and then holds;
// the narrator speaks the beat's line; the next beat starts once the line has been spoken and the
// visuals have had their time. Time is moved only with the clock's pause, seek and play.
import { create } from 'zustand'
import { currentScenario, pause, play, seek, setScenario, simTime } from './clock'
import { scenarioById } from './scenarios'
import { useSim } from './store'
import { STORY_SCENARIO, storyFacts, type StoryFacts } from './howItWorks'
import { BEATS, CHAPTERS, beatText, firstBeatOf, type Beat } from './demoScript'
import { narrate, readingTime, silence } from '../sense/narrator'
import { chime } from '../sense/fatigue'
import { useFilm } from './film'
import { useAtmos } from './atmos'
import type { World } from './scenario'

const MUTE_KEY = 'suraksha.demo.mute'
const VOICE_KEY = 'suraksha.demo.voice'
const GAP_MS = 450 // a breath between lines

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* private mode: this tab only */
  }
}

interface DemoState {
  on: boolean
  /** waiting for the story's world to be built */
  loading: boolean
  index: number
  /** performance.now() when the current beat started */
  beatStart: number
  paused: boolean
  /** performance.now() when paused, so animations hold still */
  pausedAt: number
  muted: boolean
  voice: string | null
  /** the last line has been spoken */
  done: boolean
  facts: StoryFacts | null
  start: () => void
  stop: () => void
  next: () => void
  back: () => void
  goChapter: (c: number) => void
  togglePause: () => void
  toggleMute: () => void
  setVoice: (uri: string) => void
  replay: () => void
}

const factsCache = new WeakMap<World, StoryFacts | null>()
export function factsFor(world: World) {
  if (!factsCache.has(world)) factsCache.set(world, storyFacts(world))
  return factsCache.get(world) ?? null
}

// ---------- the running beat (outside React: timers and speech callbacks) ----------

let timer: ReturnType<typeof setInterval> | null = null
let speechDone = true
let speechEndAt = 0
let fallbackAt = 0
/** when the current line was handed to the voice, and whether it has been heard yet (0 when muted) */
let speechAskedAt = 0
let speechHeard = false
let lineSecs = 0
let playUntil: number | null = null
let chimeAt = 0
let prevScenario: string | undefined
let switched = false
let prevXray = true
let prevLidar = false
let prevHeat = false

function beatNow(): Beat | undefined {
  return BEATS[useDemo.getState().index]
}

function startSpeech(b: Beat, f: StoryFacts) {
  const { muted, voice } = useDemo.getState()
  const line = beatText(b, f)
  const spoken = b.say(f)
  speechDone = false
  speechEndAt = 0
  speechHeard = false
  speechAskedAt = 0
  lineSecs = readingTime(line)
  const now = performance.now()
  const ok =
    !muted &&
    narrate(
      spoken,
      voice,
      () => {
        speechDone = true
        speechEndAt = performance.now()
      },
      () => void (speechHeard = true),
    )
  if (!ok) {
    // no voice: give the caption its reading time
    fallbackAt = now + lineSecs * 1000
    return
  }
  speechAskedAt = now
  // if the speech engine never reports the end, carry on anyway
  fallbackAt = now + (readingTime(spoken) * 1.8 + 2.5) * 1000
}

/** Start beat i: set the story's second, start the line. */
function enter(i: number) {
  const s = useDemo.getState()
  const f = s.facts
  if (!f) return
  silence()
  const idx = Math.max(0, Math.min(BEATS.length - 1, i))
  const b = BEATS[idx]
  useDemo.setState({ index: idx, beatStart: performance.now(), paused: false, done: false })
  const tm = b.time(f)
  pause()
  if ('hold' in tm) {
    seek(tm.hold)
    playUntil = null
  } else {
    seek(tm.play[0])
    play()
    playUntil = tm.play[1]
  }
  chimeAt = b.chime ? performance.now() + 350 : 0
  startSpeech(b, f)
}

function tick() {
  const s = useDemo.getState()
  if (!s.on) return
  if (s.loading) {
    const w = useSim.getState().world
    if (w && w.scenario.id === STORY_SCENARIO) {
      const facts = factsFor(w)
      if (!facts) {
        useDemo.getState().stop()
        return
      }
      useDemo.setState({ loading: false, facts })
      enter(0)
    }
    return
  }
  if (s.paused || s.done) return
  const now = performance.now()
  if (playUntil !== null && simTime() >= playUntil - 0.02) {
    pause()
    seek(playUntil)
    playUntil = null
  }
  if (chimeAt && now >= chimeAt) {
    chimeAt = 0
    if (!s.muted) chime(true)
  }
  // a voice that never starts (blocked, or no engine): fall back to reading time
  if (!speechDone && speechAskedAt && !speechHeard && now - speechAskedAt > 2500) {
    fallbackAt = Math.min(fallbackAt, speechAskedAt + lineSecs * 1000)
    speechAskedAt = 0
  }
  if (!speechDone && now >= fallbackAt) {
    speechDone = true
    speechEndAt = now
  }
  const b = beatNow()
  if (!b || !speechDone || playUntil !== null) return
  if (now - s.beatStart < (b.min ?? 0) * 1000 || now - speechEndAt < GAP_MS) return
  if (s.index + 1 < BEATS.length) enter(s.index + 1)
  else useDemo.setState({ done: true })
}

export const useDemo = create<DemoState>((set, get) => ({
  on: false,
  loading: false,
  index: 0,
  beatStart: 0,
  paused: false,
  pausedAt: 0,
  muted: read(MUTE_KEY) === '1',
  voice: read(VOICE_KEY),
  done: false,
  facts: null,
  start: () => {
    if (get().on) return
    useFilm.getState().stop()
    prevScenario = currentScenario()
    switched = scenarioById(prevScenario).id !== STORY_SCENARIO
    prevXray = useSim.getState().xray
    useSim.getState().setXray(true)
    // the point cloud and the heat layer would hide what the walkthrough shows
    const at = useAtmos.getState()
    prevLidar = at.lidar
    prevHeat = at.heat
    if (at.lidar) at.setLidar(false)
    if (at.heat) at.setHeat(false)
    set({ on: true, loading: true, index: 0, done: false, paused: false, facts: null })
    if (switched) setScenario(STORY_SCENARIO)
    timer = setInterval(tick, 100)
    tick()
  },
  stop: () => {
    if (!get().on) return
    if (timer) clearInterval(timer)
    timer = null
    silence()
    playUntil = null
    chimeAt = 0
    set({ on: false, loading: false, paused: false, done: false })
    useSim.getState().setXray(prevXray)
    if (prevLidar) useAtmos.getState().setLidar(true)
    if (prevHeat) useAtmos.getState().setHeat(true)
    if (switched && prevScenario) setScenario(prevScenario)
    else play()
  },
  next: () => {
    const s = get()
    if (!s.facts) return
    const c = CHAPTERS.findIndex((x) => x.id === BEATS[s.index].chapter)
    if (c + 1 < CHAPTERS.length) enter(firstBeatOf(c + 1))
    else {
      silence()
      set({ index: BEATS.length - 1, done: true })
    }
  },
  back: () => {
    const s = get()
    if (!s.facts) return
    const c = CHAPTERS.findIndex((x) => x.id === BEATS[s.index].chapter)
    const first = firstBeatOf(c)
    // a moment into a chapter, back restarts it; at its start, back goes to the one before
    if (s.index > first || performance.now() - s.beatStart > 2500) enter(first)
    else enter(firstBeatOf(Math.max(0, c - 1)))
  },
  goChapter: (c) => {
    if (!get().facts) return
    enter(firstBeatOf(c))
  },
  togglePause: () => {
    const s = get()
    if (!s.facts || s.done) return
    if (s.paused) {
      // resume from the start of the line, so nothing is half heard
      enter(s.index)
      return
    }
    silence()
    pause()
    if (playUntil !== null) seek(Math.min(simTime(), playUntil))
    set({ paused: true, pausedAt: performance.now() })
  },
  toggleMute: () => {
    const muted = !get().muted
    write(MUTE_KEY, muted ? '1' : null)
    set({ muted })
    const s = get()
    const b = beatNow()
    if (!s.on || s.loading || !s.facts || !b || s.paused || s.done) return
    if (muted) {
      silence()
      // the rest of the line's reading time, then on
      const left = readingTime(beatText(b, s.facts)) * 1000 - (performance.now() - s.beatStart)
      speechDone = false
      fallbackAt = performance.now() + Math.max(600, left)
    } else startSpeech(b, s.facts)
  },
  setVoice: (uri) => {
    write(VOICE_KEY, uri)
    set({ voice: uri })
    const s = get()
    const b = beatNow()
    if (s.on && !s.loading && s.facts && b && !s.paused && !s.done && !s.muted) startSpeech(b, s.facts)
  },
  replay: () => {
    if (!get().facts) return
    enter(0)
  },
}))

// development only: lets visual checks jump to any beat from the console
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __demo?: unknown }).__demo = { useDemo, enter }

/** Seconds into the current beat, held still while paused. */
export function beatElapsed() {
  const s = useDemo.getState()
  return ((s.paused ? s.pausedAt : performance.now()) - s.beatStart) / 1000
}

/** The current beat while the walkthrough is running. */
export function currentBeat(): Beat | null {
  const s = useDemo.getState()
  return s.on && !s.loading && s.facts ? BEATS[s.index] : null
}
