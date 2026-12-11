import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FACTS } from './knowledge'
import { ask, rank } from './match'
import type { AskContext } from './knowledge'

const ctx: AskContext = { world: null, feed: [], threats: [], t: 0 }
const answerOf = (q: string) => {
  const r = ask(q, ctx)
  return r.kind === 'answer' ? r.fact.id : r.kind
}

// Questions asked in other words: each must reach the right answer
const INDIRECT: [string, string][] = [
  ['what does suraksha mesh actually do?', 'what'],
  ['explain this project to me', 'what'],
  ['why do we even need this?', 'problem'],
  ['how many people get killed in road accidents in india', 'stats'],
  ['how many pedestrians died last year', 'stats'],
  ['road crash fatalities in India', 'stats'],
  ['who is this useful for', 'benefits'],
  ['who benefits from it', 'benefits'],
  ['why not just use google maps', 'existing'],
  ['how is this different from mappls', 'existing'],
  ['walk me through how the system works', 'how'],
  ['how do you decide if a threat is genuine', 'confirm'],
  ['when does a hazard become confirmed', 'confirm'],
  ['what formula do you use to combine reports', 'maths'],
  ['how is fused confidence computed', 'maths'],
  ['how much do you trust cctv compared to a resident', 'reliability'],
  ['how long until a pothole warning expires', 'halflife'],
  ['what if the camera is wrong', 'falsealarm'],
  ['how do you stop false alerts', 'falsealarm'],
  ['how does the car know about a person hidden behind a bus', 'hidden'],
  ['how do you know the pedestrian crossing isnt visible to other cars', 'hidden'],
  ['how do you find out where a pothole is', 'pothole'],
  ['how do you detect potholes', 'pothole'],
  ['which drivers get warned', 'relevance'],
  ['when is an alert critical', 'relevance'],
  ['how far does a car take to stop on a wet road', 'stopping'],
  ['what is the braking distance at 50', 'stopping'],
  ['how is a repair verified', 'clear'],
  ['what happens when the pothole gets fixed', 'clear'],
  ['what if several cars swerve at the same place', 'swerve'],
  ['can you predict flooding before it happens', 'monsoon'],
  ['does it detect when im drowsy', 'monitor'],
  ['can it tell if my eyes are off the road', 'monitor'],
  ['which ai model detects objects', 'dashcam'],
  ['can i test it with my own dashcam video', 'dashcam'],
  ['what pages does the demo have', 'surfaces'],
  ['what does the dashboard show', 'dash'],
  ['what scenarios are there', 'scenarios'],
  ['how can a resident report a pothole', 'report'],
  ['what does the bmc get', 'ops'],
  ['can it find a safer route', 'routerisk'],
  ['can a tata truck share hazards with a maruti car', 'brands'],
  ['how will data transmit among different brand cars', 'brands'],
  ['how do cars communicate with each other', 'transport'],
  ['does it need internet', 'transport'],
  ['does it work for scooty riders', 'twowheeler'],
  ['do i need to buy any new device', 'hardware'],
  ['do you send video to the cloud', 'privacy'],
  ['is my personal data safe', 'privacy'],
  ['can someone flood the network with fake reports', 'trust'],
  ['how much mobile data does it consume', 'datause'],
  ['which framework is it built with', 'stack'],
  ['is the traffic in the demo real', 'real'],
  ['is it tested', 'tests'],
  ['how will you make money', 'business'],
  ['why maruti', 'maruti'],
  ['how does this fit with suzuki connect', 'maruti'],
  ['does it work if only a few cars have it', 'adoption'],
  ['is this practical to deploy in india', 'feasibility'],
  ['how many lives could this save', 'impact'],
  ['any hazards ahead of me right now', 'live-route'],
  ['which scenario is running now', 'live-scenario'],
  ['how many hazards are confirmed now', 'live-count'],
  ['who made this', 'team'],
  ['github link please', 'links'],
  ['what are your future plans', 'future'],
  ['help', 'help'],
  ['what can you answer', 'help'],
  ['what is noisy or', 'maths'],
  ['whats v2x', 'transport'],
  ['who is jeevesh', 'team'],
]

// Questions it must not answer: off-topic, or using its words for something it doesn't know
const NOT_ANSWERED = [
  'what is the capital of france',
  'tell me a joke',
  'who won the cricket match yesterday',
  'how do i bake a chocolate cake',
  'what is the weather in paris',
  'what is the price of a maruti swift',
  'how many potholes are there in delhi',
  'write me a poem about cars',
  'what is the meaning of life',
  'how do i change a car tyre',
  'which car has the best mileage',
  'what is 2 plus 2',
  'who is the prime minister of india',
  'can you book me a cab',
  'how fast can a bus go',
  'asdfgh qwerty',
  'what is the population of mumbai',
  'how do i get a driving licence',
  'what time is it',
  'translate hello to hindi',
  // near misses: they use its words, but ask something it has no answer for
  'do you work for maruti',
  'what is a pothole',
  'is driving at night dangerous',
  'how do i fix a pothole myself',
  'can you call an ambulance',
  'what is the speed limit on jvlr',
  'how much does a dashcam cost',
  'who invented the car',
  'what is the best car to buy',
  'tell me about tesla autopilot',
  'will it rain tomorrow',
  'how many cars are sold in india',
  'is maruti a good company',
  'what is the weather today',
  'how do traffic lights work',
  'how long is the video',
  'which phone should i buy',
  'are potholes dangerous for bikes',
  'why is the sky blue',
  'can it drive the car for me',
  'what does bmc stand for',
  'is the road safe',
  'how many lanes does jvlr have',
]

describe('assistant', () => {
  it('answers every listed question with its own answer', () => {
    const wrong = FACTS.filter((f) => answerOf(f.q) !== f.id).map((f) => `${f.q} -> ${answerOf(f.q)}`)
    expect(wrong).toEqual([])
  })

  it('answers questions asked in other words', () => {
    const wrong = INDIRECT.filter(([q, id]) => answerOf(q) !== id).map(([q, id]) => {
      const r = rank(q).slice(0, 2).map((x) => `${x.fact.id} ${x.score.toFixed(2)}`)
      return `${q}: expected ${id}, got ${answerOf(q)} [${r.join(', ')}]`
    })
    expect(wrong).toEqual([])
  })

  it('never answers what it does not know', () => {
    const answered = NOT_ANSWERED.filter((q) => ask(q, ctx).kind === 'answer').map((q) => {
      const r = rank(q).slice(0, 2).map((x) => `${x.fact.id} ${x.score.toFixed(2)}`)
      return `${q} -> ${answerOf(q)} [${r.join(', ')}]`
    })
    expect(answered).toEqual([])
  })

  it('says it does not know for plainly unrelated questions', () => {
    for (const q of ['what is the capital of france', 'tell me a joke', 'how do i bake a chocolate cake', 'asdfgh qwerty']) expect(ask(q, ctx).kind, q).toBe('unknown')
  })

  it('handles greetings and questions about itself without guessing', () => {
    expect(ask('hi', ctx).kind).toBe('smalltalk')
    expect(ask('thanks!', ctx).kind).toBe('smalltalk')
    expect(ask('are you an AI?', ctx).kind).toBe('smalltalk')
  })

  it('lists every question in docs/ASSISTANT.md', () => {
    const doc = readFileSync('../docs/ASSISTANT.md', 'utf8')
    const missing = FACTS.filter((f) => !doc.includes(f.q)).map((f) => f.q)
    expect(missing).toEqual([])
  })
})
