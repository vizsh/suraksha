// The narrator for the "How it works" walkthrough. It has its own voice and its own mute,
// separate from the in-car voice switch (sense/voice.ts), so the demo can be heard or muted
// without changing what the car itself says. One sentence per utterance: some browser voices
// stop after about 15 seconds of continuous speech, and short lines keep the timing honest.

type VoiceLike = { name: string; lang: string; voiceURI?: string }

const LANGS = ['en-in', 'en-gb', 'en-us', 'en-au', 'en-ie', 'en-ca', 'en-nz', 'en-za']

/** Higher is better; below 0 is not English. Natural voices first (Indian, then British, then
 * American English), then Google's network voices, then the good Apple voices, then any English. */
export function rankVoice(v: VoiceLike): number {
  const lang = v.lang.replace('_', '-').toLowerCase()
  if (!/^en(-|$)/.test(lang)) return -1
  let s = 10
  if (/natural|neural/i.test(v.name)) s += 60
  else if (/online/i.test(v.name)) s += 40
  if (/^google/i.test(v.name)) s += 30
  if (/\b(samantha|daniel|karen|moira|serena|arthur|martha|rishi|veena)\b/i.test(v.name)) s += 25
  // the older desktop voices sound mechanical
  if (/\b(zira|david|mark|hazel|heera|ravi|george|susan|james|linda|richard)\b/i.test(v.name) && !/natural/i.test(v.name)) s -= 4
  const li = LANGS.indexOf(lang)
  if (li >= 0) s += (LANGS.length - li) * 2
  return s
}

/** A short display name: "Microsoft Neerja Online (Natural) - English (India)" becomes "Neerja, English (India)". */
export function voiceLabel(v: VoiceLike) {
  const natural = /natural|neural/i.test(v.name)
  const name = v.name
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s*Online\s*/i, ' ')
    .replace(/\s*\((Natural|Neural)\)\s*/i, ' ')
    .replace(/\s+-\s+/, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return natural ? `${name}, natural` : name
}

export function englishVoices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === 'undefined') return []
  return speechSynthesis
    .getVoices()
    .filter((v) => rankVoice(v) >= 0)
    .sort((a, b) => rankVoice(b) - rankVoice(a))
}

/** Call back whenever the browser's voice list changes (it loads late in Chrome). */
export function onVoices(fn: () => void) {
  if (typeof speechSynthesis === 'undefined') return () => {}
  speechSynthesis.addEventListener('voiceschanged', fn)
  return () => speechSynthesis.removeEventListener('voiceschanged', fn)
}

/** Split narration into sentences without breaking decimals such as 0.88. */
export function sentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Seconds a line takes to read aloud, for timing when the voice is muted or unavailable. */
export function readingTime(text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return words / 2.7 + 0.9
}

// utterances are kept referenced until they finish: Chrome drops `onend` for collected ones
const live: SpeechSynthesisUtterance[] = []
let token = 0

/** Stop the narrator now. */
export function silence() {
  token++
  live.length = 0
  if (typeof speechSynthesis === 'undefined') return
  speechSynthesis.cancel()
}

/** Speak a line sentence by sentence; `onEnd` runs once, after the last sentence (or on failure),
 * `onStart` when the voice is first heard. Returns false when there is no speech engine to use. */
export function narrate(text: string, voiceURI: string | null, onEnd: () => void, onStart?: () => void): boolean {
  silence()
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return false
  const voices = englishVoices()
  const voice = voices.find((v) => v.voiceURI === voiceURI) ?? voices[0]
  const parts = sentences(text)
  const mine = ++token
  let ended = false
  const finish = () => {
    if (ended || mine !== token) return
    ended = true
    onEnd()
  }
  const say = (i: number) => {
    if (mine !== token) return
    if (i >= parts.length) return finish()
    const u = new SpeechSynthesisUtterance(parts[i])
    if (voice) {
      u.voice = voice
      u.lang = voice.lang
    } else u.lang = 'en-IN'
    u.rate = 1
    u.pitch = 1
    if (i === 0 && onStart) u.onstart = () => mine === token && onStart()
    u.onend = () => say(i + 1)
    u.onerror = (e) => {
      // "interrupted" and "canceled" come from our own silence(); anything else, move on
      if (e.error === 'interrupted' || e.error === 'canceled') return
      say(i + 1)
    }
    live.push(u)
    speechSynthesis.speak(u)
    // a paused engine (Chrome after a tab switch) never starts the queue
    if (speechSynthesis.paused) speechSynthesis.resume()
  }
  // Chrome can drop an utterance queued in the same moment as a cancel
  setTimeout(() => say(0), 80)
  return true
}
