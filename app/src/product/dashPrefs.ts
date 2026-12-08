// Driver preferences for the in-dash screen, kept on this device: which warnings to show and
// speak, the voice language, and whether the lane view draws the stopping-distance envelope.
import { create } from 'zustand'
import type { FeedView } from '../world/store'

export interface DashPrefs {
  /** 'critical': only warnings that need action now are shown and spoken */
  alerts: 'all' | 'critical'
  lang: 'en' | 'hi'
  envelope: boolean
}

const KEY = 'suraksha.dash'
const DEFAULTS: DashPrefs = { alerts: 'all', lang: 'en', envelope: true }

function load(): DashPrefs {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<DashPrefs>) } : DEFAULTS
  } catch {
    return DEFAULTS
  }
}

export const useDashPrefs = create<DashPrefs & { set: (p: Partial<DashPrefs>) => void }>((set, get) => ({
  ...load(),
  set: (p) => {
    set(p)
    const { alerts, lang, envelope } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ alerts, lang, envelope }))
    } catch {
      /* storage may be unavailable in private mode */
    }
  },
}))

/** Feed items the driver has chosen to see. */
export function shownFeed(feed: FeedView[], alerts: DashPrefs['alerts']) {
  return alerts === 'critical' ? feed.filter((f) => f.tier === 'critical') : feed
}

// ---------------------------------------------------------------------------------------------
// Hindi voice: what each warning is called, and where it is
// ---------------------------------------------------------------------------------------------

const HINDI: Record<string, string> = {
  pedestrian: 'पैदल यात्री सड़क पार कर रहा है',
  pothole: 'गड्ढा',
  barricade: 'बिना निशान का बैरिकेड',
  'speed-breaker': 'बिना रंग का स्पीड ब्रेकर',
  debris: 'सड़क पर मलबा',
  waterlogging: 'सड़क पर पानी भरा है',
  'stalled-vehicle': 'रुकी हुई गाड़ी',
  animal: 'सड़क पर जानवर',
  manhole: 'खुला मैनहोल',
  'erratic-vehicle': 'खतरनाक ढंग से चलता वाहन',
  unknown: 'सड़क पर रुकावट',
  footpath: 'टूटा फुटपाथ',
  'risk-zone': 'खतरे वाला इलाका',
}

/** The spoken Hindi warning for one feed item, for example "गड्ढा। लेन 2, 40 मीटर आगे।" */
export function hindiAlert(f: FeedView) {
  const th = f.threat
  const possible = th.state === 'potential' || th.state === 'noticed'
  const name = `${possible ? 'संभावित ' : ''}${HINDI[th.kind] ?? HINDI.unknown}`
  const lane = /lane (\d)/i.exec(th.lane)
  const where = lane ? `लेन ${lane[1]}, ` : /all lanes/i.test(th.lane) ? 'सभी लेन, ' : ''
  const ahead = Math.max(0, Math.round(f.ahead / 5) * 5)
  return `${name}। ${where}${ahead} मीटर आगे।`
}

/** Whether this browser has a Hindi voice to speak with (the list fills in asynchronously). */
export function hasHindiVoice() {
  if (typeof speechSynthesis === 'undefined') return false
  return speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith('hi'))
}
