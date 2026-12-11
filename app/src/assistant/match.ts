// Matching a question to the knowledge base, with a confidence that has to be earned.
//
// Each entry is scored three ways and the best counts:
//   cover:   how much of the question the entry accounts for (precision, rare words weigh more)
//            mixed with how much of the entry's key concepts the question names (recall)
//   example: overlap with the entry's own question and the other ways people ask it
//   pattern: a wording that is unmistakably this question adds a bonus
// An entry is only considered when the question contains every concept it requires.
//
// Then a decision, never a guess:
//   answer   when the best score is high and clearly ahead of the next one
//   clarify  when something is close but not certain: offer the closest questions
//   unknown  otherwise, and say so
import { FACTS, type AskContext, type Fact } from './knowledge'
import { SOFT, analyse } from './text'

export const ANSWER_AT = 0.68
export const MARGIN = 0.1
export const CLARIFY_AT = 0.45

interface Indexed {
  fact: Fact
  vocab: Set<string>
  keys: string[]
  need: string[][]
  examples: Set<string>[]
}

function concepts(text: string, extra?: Set<string>) {
  return analyse(text, extra).concepts
}

// the knowledge base's own words are known words, so they never count as unknown
const BASE_VOCAB = new Set<string>()
for (const f of FACTS) for (const s of [f.q, ...f.alts]) for (const c of concepts(s)) BASE_VOCAB.add(c)

const INDEX: Indexed[] = FACTS.map((fact) => {
  const examples = [fact.q, ...fact.alts].map((s) => new Set(concepts(s, BASE_VOCAB)))
  const vocab = new Set<string>()
  for (const e of examples) for (const c of e) vocab.add(c)
  const keys = fact.keys.flatMap((k) => concepts(k, BASE_VOCAB))
  const need = fact.need.map((g) => g.flatMap((k) => concepts(k, BASE_VOCAB)))
  for (const k of keys) vocab.add(k)
  for (const g of need) for (const k of g) vocab.add(k)
  return { fact, vocab, keys, need, examples }
})

// rarer concepts say more about which question is meant
const DF = new Map<string, number>()
for (const e of INDEX) for (const c of e.vocab) DF.set(c, (DF.get(c) ?? 0) + 1)
const N = INDEX.length
const MAX_IDF = Math.log(1 + N)
const idf = (c: string) => (DF.has(c) ? Math.log(1 + N / DF.get(c)!) : MAX_IDF)
const weight = (c: string) => (SOFT.has(c) ? 0.25 : 1) * idf(c)

export interface Scored {
  fact: Fact
  score: number
}

export type Reply =
  | { kind: 'answer'; fact: Fact; text: string; confidence: number; exact: boolean }
  | { kind: 'clarify'; options: Fact[]; confidence: number }
  | { kind: 'unknown'; confidence: number }
  | { kind: 'smalltalk'; text: string }

/** Score every entry for a question, best first. Exposed for tests and the debug view. */
export function rank(question: string): Scored[] {
  const text = question.toLowerCase()
  const q = concepts(question, BASE_VOCAB)
  const set = new Set(q)
  const hard = [...set].filter((c) => !SOFT.has(c))
  const out: Scored[] = []
  for (const e of INDEX) {
    const pattern = e.fact.patterns?.some((re) => re.test(text)) ?? false
    if (!pattern && !e.need.every((g) => g.some((c) => set.has(c)))) continue
    // a bare "why?" or "how?" says too little to answer anything
    if (!pattern && hard.length === 0 && set.size < 2) continue
    // cover: precision over the question's meaningful concepts, recall over the entry's keys
    const hardW = hard.reduce((s, c) => s + idf(c), 0)
    const precision = hardW === 0 ? 1 : hard.filter((c) => e.vocab.has(c)).reduce((s, c) => s + idf(c), 0) / hardW
    const keyW = e.keys.reduce((s, c) => s + weight(c), 0) || 1
    const recall = e.keys.filter((c) => set.has(c)).reduce((s, c) => s + weight(c), 0) / keyW
    const cover = 0.6 * precision + 0.4 * recall
    // example: weighted overlap with each way of asking it
    let example = 0
    for (const ex of e.examples) {
      let inter = 0
      let union = 0
      for (const c of new Set([...set, ...ex])) {
        const w = weight(c)
        union += w
        if (set.has(c) && ex.has(c)) inter += w
      }
      if (union > 0) example = Math.max(example, inter / union)
    }
    // a question that adds nothing the entry knows can't be fully about it
    const score = Math.min(1, Math.max(cover * precision ** 0.5, example) + (pattern ? 0.3 : 0))
    out.push({ fact: e.fact, score })
  }
  return out.sort((a, b) => b.score - a.score)
}

const GREET = /^\s*(hi+|hello+|hey+|namaste|hola|good (morning|afternoon|evening)|yo)\b[\s!.,]*(there|suraksha|bot)?[\s!.,]*$/i
const THANKS = /^\s*(thanks?|thank you|thx|ty|great|cool|nice|ok(ay)?|got it|perfect|awesome)\b[\s!.,a-z]{0,20}$/i
const IDENTITY = /\b(who|what) are you\b|\bare you (an? )?(ai|bot|robot|human|real person|chat ?gpt|gpt|llm)\b|\byour name\b/i

/** The reply to a question: an answer only when it is clearly the question on the list. */
export function ask(question: string, ctx: AskContext): Reply {
  const trimmed = question.trim()
  if (!trimmed) return { kind: 'unknown', confidence: 0 }
  if (GREET.test(trimmed)) return { kind: 'smalltalk', text: 'Hello. Ask me about SuRaksha Mesh: how it works, its features, the numbers behind it, or what is happening in the demo right now.' }
  if (THANKS.test(trimmed)) return { kind: 'smalltalk', text: 'You’re welcome. Ask another question any time.' }
  if (IDENTITY.test(trimmed))
    return { kind: 'smalltalk', text: 'I’m the SuRaksha Mesh assistant. I answer from a fixed list of checked answers about this project, right here in your browser, with no AI model. If I don’t know something, I say so instead of guessing.' }
  const ranked = rank(trimmed)
  const [best, second] = ranked
  if (!best) return { kind: 'unknown', confidence: 0 }
  const lead = best.score - (second?.score ?? 0)
  if (best.score >= ANSWER_AT && lead >= MARGIN) {
    const text = typeof best.fact.a === 'function' ? best.fact.a(ctx) : best.fact.a
    const exact = [best.fact.q, ...best.fact.alts].some((s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim() === trimmed.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim())
    return { kind: 'answer', fact: best.fact, text, confidence: best.score, exact }
  }
  if (best.score >= CLARIFY_AT) {
    const options = ranked.filter((r) => r.score >= CLARIFY_AT && r.score >= best.score - 0.2).slice(0, 3).map((r) => r.fact)
    return { kind: 'clarify', options, confidence: best.score }
  }
  return { kind: 'unknown', confidence: best.score }
}

export { FACTS }
