import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildWorld } from './scenario'
import { storyFacts, STORY_SCENARIO } from './howItWorks'
import { BEATS, CHAPTERS, beatText, firstBeatOf } from './demoScript'
import { rankVoice, readingTime, sentences, voiceLabel } from '../sense/narrator'
import { LOOP } from './clock'
import type { CorridorData } from './corridor'

const data = JSON.parse(readFileSync('public/data/corridor.json', 'utf8')) as CorridorData
const f = storyFacts(buildWorld(data, STORY_SCENARIO))!

describe('How it works: the script', () => {
  it('every line is filled in, in plain UI copy', () => {
    for (const b of BEATS) {
      for (const line of [b.say(f), beatText(b, f)]) {
        expect(line.length).toBeGreaterThan(10)
        expect(line).not.toMatch(/undefined|NaN|null|Infinity/)
        expect(line).not.toMatch(/—/) // no em dashes
      }
    }
  })

  it('chapters run in order and each has at least one beat', () => {
    let last = -1
    for (const b of BEATS) {
      const c = CHAPTERS.findIndex((x) => x.id === b.chapter)
      expect(c).toBeGreaterThanOrEqual(last)
      last = c
    }
    CHAPTERS.forEach((_, i) => expect(firstBeatOf(i)).toBeGreaterThanOrEqual(0))
  })

  it('holds and plays stay inside the loop and move forward', () => {
    for (const b of BEATS) {
      const tm = b.time(f)
      if ('hold' in tm) {
        expect(tm.hold).toBeGreaterThanOrEqual(0)
        expect(tm.hold).toBeLessThan(LOOP)
      } else {
        expect(tm.play[1]).toBeGreaterThan(tm.play[0])
        expect(tm.play[1]).toBeLessThan(LOOP)
      }
    }
  })

  it('states the numbers the engine computed', () => {
    const fuse2 = BEATS.find((b) => b.id === 'fuse2')!.say(f)
    expect(fuse2).toContain(f.atSecond.confidence.toFixed(2))
    expect(fuse2).toContain(f.atSecond.state)
    expect(BEATS.find((b) => b.id === 'second')!.say(f)).toContain(String(f.second.conf))
    const seen = BEATS.find((b) => b.id === 'seen')!.say(f)
    expect(seen).toContain(f.lead.toFixed(1))
  })

  it('runs about three minutes', () => {
    const total = BEATS.reduce((s, b) => s + Math.max(b.min ?? 0, readingTime(b.say(f))) + 0.45, 0)
    console.log(`about ${Math.round(total)} s\n` + BEATS.map((b) => `[${b.chapter}] ${b.say(f)}`).join('\n'))
    expect(total).toBeGreaterThan(120)
    expect(total).toBeLessThan(300)
  })
})

describe('How it works: the narrator', () => {
  it('splits sentences without breaking decimals', () => {
    expect(sentences('A car camera counts 0.8. Times 0.88, that is 0.70: possible.')).toEqual(['A car camera counts 0.8.', 'Times 0.88, that is 0.70: possible.'])
  })
  it('prefers natural Indian, British and American English voices', () => {
    const v = (name: string, lang: string) => ({ name, lang })
    const ranked = [
      v('Microsoft David - English (United States)', 'en-US'),
      v('Google UK English Female', 'en-GB'),
      v('Microsoft Neerja Online (Natural) - English (India)', 'en-IN'),
      v('Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB'),
      v('Google हिन्दी', 'hi-IN'),
    ].sort((a, b) => rankVoice(b) - rankVoice(a))
    expect(ranked.map((x) => x.name.split(' ')[1])).toEqual(['Neerja', 'Sonia', 'UK', 'David', 'हिन्दी'])
    expect(rankVoice(v('Google हिन्दी', 'hi-IN'))).toBeLessThan(0)
    expect(voiceLabel(v('Microsoft Neerja Online (Natural) - English (India)', 'en-IN'))).toBe('Neerja, English (India), natural')
  })
})
