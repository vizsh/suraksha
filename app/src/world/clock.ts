// One clock for every surface and every device.
// Engine time is wall-clock based, so a phone, a laptop and a projector that open the app
// independently all show the same moment of the scenario without any server.
// The director can pause or seek; that state is shared across tabs (BroadcastChannel)
// and, when the shared event API is configured, across devices.

export const LOOP = 48 // seconds per scenario loop
const LOOP_MS = LOOP * 1000

export interface ClockState {
  offsetMs: number // engine time = Date.now() - offsetMs
  paused: boolean
  pausedAt: number // engine ms frozen while paused
  stamp: number // wall ms when this state was set; newest wins
  scenario?: string // which scenario every device plays (scenarios.ts); absent means the default
}

const KEY = 'suraksha.clock'
const listeners = new Set<() => void>()
let state: ClockState = read() ?? { offsetMs: 0, paused: false, pausedAt: 0, stamp: 0 }

function read(): ClockState | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    return raw ? (JSON.parse(raw) as ClockState) : null
  } catch {
    return null
  }
}

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('suraksha-clock') : null
channel?.addEventListener('message', (e: MessageEvent<ClockState>) => applyClock(e.data, false))

/** Adopt a clock state from another tab or device if it is newer than ours. */
export function applyClock(next: ClockState, broadcast = true) {
  if (!next || next.stamp <= state.stamp) return
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* storage may be unavailable in private mode */
  }
  if (broadcast) channel?.postMessage(state)
  listeners.forEach((l) => l())
}

export function onClockChange(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function clockState() {
  return state
}

// A page can drive the scenario itself (the landing page scrubs it with scroll).
// The override is local to this tab and never broadcast.
let override: number | null = null
let overrideLoop = 0
export function setOverride(t: number | null) {
  if (t !== null && override === null) overrideLoop = Math.floor((Date.now() - state.offsetMs) / LOOP_MS)
  override = t
}

/** Engine time in ms. */
export function engineNow() {
  if (override !== null) return overrideLoop * LOOP_MS + override * 1000
  return state.paused ? state.pausedAt : Date.now() - state.offsetMs
}

/** Seconds into the current scenario loop. */
export function simTime() {
  const s = engineNow() / 1000
  return ((s % LOOP) + LOOP) % LOOP
}

/** Engine ms at which the current loop started. */
export function loopStart() {
  const now = engineNow()
  return now - (((now % LOOP_MS) + LOOP_MS) % LOOP_MS)
}

export function loopIndex() {
  return Math.floor(engineNow() / LOOP_MS)
}

/** A stamp for a change made here: now, but always after the current state (a clock stamped
 * ahead of this device's, by another device or an old tab, must not lock the controls). */
function nextStamp() {
  return Math.max(Date.now(), state.stamp + 1)
}

/** Jump to second t of the current loop, keeping play or pause. */
export function seek(t: number) {
  const target = loopStart() + Math.max(0, Math.min(LOOP - 0.01, t)) * 1000
  const now = Date.now()
  const stamp = nextStamp()
  applyClock(
    state.paused
      ? { ...state, pausedAt: target, stamp }
      : { offsetMs: now - target, paused: false, pausedAt: 0, stamp, scenario: state.scenario },
  )
}

export function pause() {
  if (state.paused) return
  applyClock({ ...state, paused: true, pausedAt: engineNow(), stamp: nextStamp() })
}

export function play() {
  if (!state.paused) return
  const now = Date.now()
  applyClock({ offsetMs: now - state.pausedAt, paused: false, pausedAt: 0, stamp: nextStamp(), scenario: state.scenario })
}

/** Back to the shared wall-clock timeline that every device follows by default. */
export function resync() {
  applyClock({ offsetMs: 0, paused: false, pausedAt: 0, stamp: nextStamp(), scenario: state.scenario })
}

/** Switch every device to another scenario, from its first second. */
export function setScenario(id: string) {
  const now = Date.now()
  // start the loop now: engine time = now - offset lands on a multiple of the loop length
  const offsetMs = now - Math.ceil(now / LOOP_MS) * LOOP_MS
  applyClock({ offsetMs, paused: false, pausedAt: 0, stamp: nextStamp(), scenario: id })
}

export function currentScenario() {
  return state.scenario
}

// ---------------------------------------------------------------------------------------------
// Links to a moment: /car?scenario=jvlr-night&t=22.5&pause=1 opens any surface at that second
// ---------------------------------------------------------------------------------------------

const LINK_KEYS = ['scenario', 't', 'pause']

/** A link that opens this surface (or another path) at the current scenario second. */
export function momentLink(path?: string) {
  const t = simTime()
  const q = new URLSearchParams()
  if (state.scenario) q.set('scenario', state.scenario)
  q.set('t', t.toFixed(1))
  if (state.paused) q.set('pause', '1')
  return `${location.origin}${path ?? location.pathname}?${q}`
}

/** Adopt a moment from the address bar, then tidy the address so a reload does not repeat it. */
function applyLink() {
  if (typeof location === 'undefined') return
  const q = new URLSearchParams(location.search)
  if (!LINK_KEYS.some((k) => q.has(k))) return
  const now = Date.now()
  // a link the user opened always wins here, even over a clock stamped ahead of this device's
  const stamp = nextStamp()
  const scenario = q.get('scenario') ?? state.scenario
  if (!q.has('t') && !q.has('pause')) {
    // a scenario alone (the phone pairing link): switch to it but keep the shared time
    applyClock({ ...state, stamp, scenario })
  } else {
    const t = Math.max(0, Math.min(LOOP - 0.05, Number(q.get('t') ?? 0) || 0))
    const paused = q.get('pause') === '1'
    // engine time t (in loop 0) at this instant, playing or held
    applyClock({ offsetMs: now - t * 1000, paused, pausedAt: t * 1000, stamp, scenario })
  }
  for (const k of LINK_KEYS) q.delete(k)
  const rest = q.toString()
  history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`)
}
applyLink()
