// One voice switch for every screen. The cockpit, the in-dash screen and the driver monitor all
// speak through `say` and chime through `ding`; with the voice off, nothing is spoken or chimed,
// and switching it off stops anything already speaking at once, in every open tab.
import { create } from 'zustand'
import { chime, speak } from './fatigue'

const KEY = 'suraksha.voice'

function stored() {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

/** Stop anything speaking or queued to speak, right now. */
export function hush() {
  if (typeof speechSynthesis === 'undefined') return
  speechSynthesis.cancel()
  // some voices keep a sentence in flight after cancel(); a second cancel on the next tick stops it
  setTimeout(() => speechSynthesis.cancel(), 0)
}

export const useVoice = create<{ on: boolean; set: (on: boolean) => void; toggle: () => void }>((set, get) => ({
  on: stored(),
  set: (on) => {
    if (!on) hush()
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off')
    } catch {
      /* private mode: this tab only */
    }
    set({ on })
    if (on) chime(false)
  },
  toggle: () => get().set(!get().on),
}))

// another tab switched the voice: follow it (and stop speaking here too)
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    const on = e.newValue === 'on'
    if (!on) hush()
    useVoice.setState({ on })
  })

/** Speak, only while the voice is on. */
export function say(text: string, lang: 'en' | 'hi' = 'en') {
  if (!useVoice.getState().on) return
  speak(text, lang, () => useVoice.getState().on)
}

/** Chime, only while the voice is on. */
export function ding(urgent: boolean, pan = 0) {
  if (!useVoice.getState().on) return
  chime(urgent, pan)
}
