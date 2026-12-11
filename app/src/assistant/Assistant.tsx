// "Ask SuRaksha": answers from a fixed list of checked answers, in the browser, with no AI model.
// It says which listed question it matched, offers the closest questions when it isn't sure,
// and says plainly when it doesn't know.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Link, useLocation } from 'wouter'
import { ChatCircleTextIcon, ListBulletsIcon, PaperPlaneRightIcon, XIcon } from '@phosphor-icons/react'
import { create } from 'zustand'
import { FACTS, TOPICS, type Fact } from './knowledge'
import { ask, type Reply } from './match'
import { useSim } from '../world/store'
import { simTime } from '../world/clock'
import { useFilm } from '../world/film'
import { useDemo } from '../world/demo'

export const useAssistant = create<{ open: boolean; setOpen: (v: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))

type Msg = { id: number; from: 'you'; text: string } | { id: number; from: 'bot'; reply: Reply | { kind: 'intro' } | { kind: 'list' } }

const STARTERS = ['What is SuRaksha Mesh?', 'How do you warn about someone hidden behind a bus?', 'How does data move between different car brands?', 'Why Maruti Suzuki?']

/** Text with [label](href) links: routes stay in the app, other links open a new tab. */
function Rich({ text }: { text: string }) {
  const parts: ReactNode[] = []
  const re = /\[([^\]]+)\]\(([^)]+)\)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const [, label, href] = m
    parts.push(
      href.startsWith('/') ? (
        <Link key={m.index} href={href} className="text-live underline underline-offset-2">
          {label}
        </Link>
      ) : (
        <a key={m.index} href={href} target="_blank" rel="noreferrer" className="text-live underline underline-offset-2">
          {label}
        </a>
      ),
    )
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}

function QuestionList({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="space-y-3">
      {TOPICS.map((topic) => (
        <div key={topic}>
          <div className="text-[12px] font-semibold text-ink-2">{topic}</div>
          <div className="mt-1 flex flex-col">
            {FACTS.filter((f) => f.topic === topic).map((f) => (
              <button key={f.id} onClick={() => onPick(f.q)} className="border-b border-rule/50 py-1.5 text-left text-[13px] leading-snug text-ink hover:text-live">
                {f.q}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Chips({ items, onPick }: { items: string[]; onPick: (q: string) => void }) {
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {items.map((q) => (
        <button key={q} onClick={() => onPick(q)} className="rounded-[2px] bg-clay px-2.5 py-1.5 text-left text-[13px] leading-snug text-ink hover:bg-clay-shade" style={{ boxShadow: 'inset 0 0 0 1px rgba(28,34,38,0.18)' }}>
          {q}
        </button>
      ))}
    </div>
  )
}

function BotMessage({ reply, onPick, onList }: { reply: Reply | { kind: 'intro' } | { kind: 'list' }; onPick: (q: string) => void; onList: () => void }) {
  if (reply.kind === 'intro')
    return (
      <>
        <p>I answer questions about SuRaksha Mesh from a list of checked answers. If a question isn’t on it, I say I don’t know rather than guess.</p>
        <Chips items={STARTERS} onPick={onPick} />
        <button onClick={onList} className="mt-2 text-[13px] text-live underline underline-offset-2">
          See every question I can answer
        </button>
      </>
    )
  if (reply.kind === 'list')
    return (
      <>
        <p className="mb-2">Every question I can answer, by topic. Pick one, or ask in your own words.</p>
        <QuestionList onPick={onPick} />
      </>
    )
  if (reply.kind === 'smalltalk') return <p>{reply.text}</p>
  if (reply.kind === 'answer')
    return (
      <>
        <p>
          <Rich text={reply.text} />
        </p>
        <p className="mt-1.5 text-[12px] text-ink-3">
          {reply.exact ? 'Listed question' : `Matched to: “${reply.fact.q}”`}
          {reply.fact.src ? ` · Source: ${reply.fact.src}` : ''}
        </p>
      </>
    )
  if (reply.kind === 'clarify')
    return (
      <>
        <p>I’m not sure which question you mean, so I won’t guess. Did you mean one of these?</p>
        <Chips items={reply.options.map((f: Fact) => f.q)} onPick={onPick} />
      </>
    )
  return (
    <>
      <p>I don’t know the answer to that. I only answer questions about SuRaksha Mesh that are on my list of checked answers.</p>
      <button onClick={onList} className="mt-1.5 text-[13px] text-live underline underline-offset-2">
        See what I can answer
      </button>
    </>
  )
}

export function Assistant() {
  const open = useAssistant((s) => s.open)
  const setOpen = useAssistant((s) => s.setOpen)
  const film = useFilm((s) => s.on)
  const demo = useDemo((s) => s.on)
  const [path] = useLocation()
  const [msgs, setMsgs] = useState<Msg[]>([{ id: 0, from: 'bot', reply: { kind: 'intro' } }])
  const [draft, setDraft] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const nextId = useRef(1)

  const send = (text: string) => {
    const q = text.trim()
    if (!q) return
    const s = useSim.getState()
    const reply = ask(q, { world: s.world, feed: s.feed, threats: s.threats, t: simTime() })
    const id = nextId.current
    nextId.current += 2
    setMsgs((m) => [...m, { id, from: 'you', text: q }, { id: id + 1, from: 'bot', reply: reply.kind === 'answer' && reply.fact.id === 'help' ? { kind: 'list' } : reply }])
    setDraft('')
  }
  const showList = () => {
    const id = nextId.current
    nextId.current += 1
    setMsgs((m) => [...m, { id, from: 'bot', reply: { kind: 'list' } }])
  }

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs])
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  // the phone app has its own tab bar at the bottom: sit above it there
  const lift = path === '/app' ? 'bottom-[96px] md:bottom-4' : 'bottom-4'
  const count = FACTS.length
  if (film || demo) return null

  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button
            key="launcher"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            onClick={() => setOpen(true)}
            className={`fixed right-4 ${lift} z-[70] flex items-center gap-2 rounded-[2px] bg-ink px-3.5 py-2.5 text-[14px] text-clay shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)] hover:bg-ink-2`}
            aria-label="Ask SuRaksha a question"
          >
            <ChatCircleTextIcon size={18} />
            Ask SuRaksha
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {open && (
          <motion.section
            key="panel"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className={`fixed right-4 ${lift} z-[70] flex h-[min(620px,calc(100dvh-96px))] w-[min(420px,calc(100vw-32px))] flex-col rounded-[2px] bg-clay text-ink shadow-[0_30px_80px_-30px_rgba(0,0,0,0.7)]`}
            style={{ boxShadow: 'inset 0 0 0 1px rgba(28,34,38,0.25), 0 30px 80px -30px rgba(0,0,0,0.7)' }}
            role="dialog"
            aria-label="Ask SuRaksha"
          >
            <header className="flex items-start gap-3 border-b border-rule px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold">Ask SuRaksha</div>
                <div className="text-[12px] leading-snug text-ink-3">{count} checked answers, in your browser. No AI model, no guessing.</div>
              </div>
              <button onClick={showList} className="grid h-8 w-8 place-items-center rounded-[2px] hover:bg-clay-deep" aria-label="Every question I can answer" title="Every question I can answer">
                <ListBulletsIcon size={18} />
              </button>
              <button onClick={() => setOpen(false)} className="grid h-8 w-8 place-items-center rounded-[2px] hover:bg-clay-deep" aria-label="Close">
                <XIcon size={18} />
              </button>
            </header>
            <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-[14px] leading-relaxed">
              {msgs.map((m) =>
                m.from === 'you' ? (
                  <div key={m.id} className="ml-10 rounded-[2px] bg-ink px-3 py-2 text-clay">
                    {m.text}
                  </div>
                ) : (
                  <div key={m.id} className="mr-6 rounded-[2px] bg-clay-deep/70 px-3 py-2.5">
                    <BotMessage reply={m.reply} onPick={send} onList={showList} />
                  </div>
                ),
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                send(draft)
              }}
              className="flex gap-2 border-t border-rule p-3"
            >
              <input
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask about the project, its logic or the demo"
                className="min-w-0 flex-1 rounded-[2px] bg-white/60 px-3 py-2 text-[14px] text-ink placeholder:text-ink-3 focus:outline-none"
                style={{ boxShadow: 'inset 0 0 0 1px rgba(28,34,38,0.25)' }}
                aria-label="Your question"
              />
              <button type="submit" className="grid w-10 place-items-center rounded-[2px] bg-ink text-clay hover:bg-ink-2 disabled:opacity-40" disabled={!draft.trim()} aria-label="Send">
                <PaperPlaneRightIcon size={18} />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  )
}
