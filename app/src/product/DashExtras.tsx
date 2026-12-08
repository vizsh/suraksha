// Interactive parts of the in-dash screen. Every button here does something real: reports and
// "still there / not there" become observations the engine fuses, and every other screen sees
// them through the shared event log.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CarIcon, CheckIcon, DropIcon, PlantIcon, SpeakerHighIcon, SpeakerSlashIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react'
import { useSim, threatForObservation, ago, type FeedView, type ThreatView } from '../world/store'
import { useEvents } from '../sync/events'
import { engineNow, loopStart, simTime } from '../world/clock'
import { EGO_PLATE, egoAbsS, egoSpeed, type World } from '../world/scenario'
import { chime, speak } from '../sense/fatigue'
import { STATE, StateGlyph, alertCopy, topAlert } from './bits'
import type { HazardKind } from '../engine/types'

const PANEL = 'rounded-[22px] bg-[#0b1218]/92 backdrop-blur-md'
const RING = { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.09)' }
export const DRIVER_ID = `driver:${EGO_PLATE}`

// ---------------------------------------------------------------------------------------------
// Voice alerts: each new warning spoken once, the chime panned to the hazard's side
// ---------------------------------------------------------------------------------------------

export function useDashVoice(world: World, on: boolean) {
  const feed = useSim((s) => s.feed)
  const spoken = useRef(new Set<string>())
  useEffect(() => {
    if (!on) return
    const top = topAlert(feed)
    if (!top) return
    const key = `${top.id}:${top.threat.state}:${top.tier}`
    if (spoken.current.has(key)) return
    spoken.current.add(key)
    const c = alertCopy(top)
    const pan = (top.threat.offset - world.egoLane(useSim.getState().t)) / 6
    chime(top.tier === 'critical', top.threat.kind === 'pedestrian' ? -0.8 : pan)
    speak(`${c.title}. ${c.detail.replace(' m', ' metres')}.`)
  }, [feed, on, world])
}

export function VoiceToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <button
      onClick={() => {
        set(!on)
        if (!on) chime(false)
      }}
      aria-pressed={on}
      aria-label={on ? 'Voice alerts on' : 'Voice alerts off'}
      className="flex items-center gap-2.5 rounded-full bg-white/[0.06] px-4 py-1.5 text-[18px] text-white/80 hover:bg-white/[0.1]"
    >
      {on ? <SpeakerHighIcon size={22} weight="fill" className="text-[#4aa3ff]" /> : <SpeakerSlashIcon size={22} />}
      {on ? 'Voice on' : 'Voice off'}
    </button>
  )
}

// ---------------------------------------------------------------------------------------------
// Reports from the driver: one tap, a real observation at the car's position and lane
// ---------------------------------------------------------------------------------------------

/** A report from this car's driver: positive ("it's here") or negative ("passed, nothing there"). */
function driverObservation(kind: HazardKind, pos: [number, number], polarity: 1 | -1, how: string) {
  return {
    id: `drv-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
    t: engineNow(),
    kind,
    source: 'citizen' as const,
    // one vote per source: each tap from this car counts once per hazard, never twice
    sourceId: DRIVER_ID,
    reputation: 0.75,
    pos,
    conf: 0.85,
    polarity,
    who: `Driver, ${EGO_PLATE}`,
    how,
  }
}

const REPORTS: { kind: HazardKind; label: string; Icon: typeof DropIcon }[] = [
  { kind: 'pothole', label: 'Pothole', Icon: WarningCircleIcon },
  { kind: 'waterlogging', label: 'Water', Icon: DropIcon },
  { kind: 'debris', label: 'Debris', Icon: PlantIcon },
  { kind: 'stalled-vehicle', label: 'Stalled', Icon: CarIcon },
]

export function ReportRail({ world, onSent }: { world: World; onSent: (id: string, label: string) => void }) {
  const add = useEvents((s) => s.addObservation)
  const send = (kind: HazardKind, label: string) => {
    const t = simTime()
    // just ahead of the car, in its lane: where the driver is looking
    const p = world.path.at(egoAbsS(world, t) + 18, world.egoLane(t))
    const o = driverObservation(kind, [p.x, p.z], 1, `In-dash one-tap report: ${label.toLowerCase()}`)
    add(o)
    chime(false)
    onSent(o.id, label)
  }
  return (
    <div className={'flex flex-col gap-2 p-2 ' + PANEL} style={RING}>
      <span className="px-1 pt-1 text-center text-[13px] uppercase tracking-[0.14em] text-white/45">Report</span>
      {REPORTS.map(({ kind, label, Icon }) => (
        <button
          key={kind}
          onClick={() => send(kind, label)}
          className="flex w-[92px] flex-col items-center gap-1 rounded-[16px] bg-white/[0.05] py-2.5 text-[15px] text-white/85 transition-colors hover:bg-[#4aa3ff]/20 active:scale-[0.97]"
        >
          <Icon size={30} weight="duotone" className="text-[#7fb6e6]" />
          {label}
        </button>
      ))}
    </div>
  )
}

/** Follows a report from this dash through the network: noticed → possible → confirmed. */
export function ReportToast({ sent, onDone }: { sent: { id: string; label: string } | null; onDone: () => void }) {
  const threats = useSim((s) => s.threats)
  const th = sent ? threatForObservation(threats, sent.id) : undefined
  useEffect(() => {
    if (!sent) return
    const id = setTimeout(onDone, 9000)
    return () => clearTimeout(id)
  }, [sent, onDone])
  return (
    <AnimatePresence>
      {sent && (
        <motion.div
          key={sent.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className={'flex items-center gap-4 px-5 py-3.5 ' + PANEL}
          style={{ boxShadow: `inset 0 0 0 1.5px ${th ? STATE[th.state].color : 'rgba(74,163,255,0.7)'}` }}
        >
          {th ? <StateGlyph state={th.state} size={30} night /> : <CheckIcon size={28} className="text-[#4aa3ff]" />}
          <span className="leading-tight">
            <span className="block text-[21px] font-semibold">{sent.label} reported</span>
            <span className="block text-[16px] text-white/65">
              {th ? `${STATE[th.state].word} · ${th.sourceCount} source${th.sourceCount === 1 ? '' : 's'} · ${Math.round(th.confidence * 100)}%` : 'Sent to the network'}
            </span>
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ---------------------------------------------------------------------------------------------
// Evidence sheet: what the network knows about one hazard, and the driver's answer
// ---------------------------------------------------------------------------------------------

/** Sources grouped by who sent them: the newest message from each sender, and how many they sent. */
function bySender(sources: ThreatView['sources']) {
  const out = new Map<string, { s: ThreatView['sources'][number]; n: number }>()
  for (const s of [...sources].sort((a, b) => a.ageMs - b.ageMs)) {
    const k = `${s.who}|${s.clear}`
    const g = out.get(k)
    if (g) g.n++
    else out.set(k, { s, n: 1 })
  }
  return [...out.values()]
}

export function EvidenceSheet({ id, world, onClose }: { id: string; world: World; onClose: () => void }) {
  const threats = useSim((s) => s.threats)
  const feed = useSim((s) => s.feed)
  const add = useEvents((s) => s.addObservation)
  const [answered, setAnswered] = useState<1 | -1 | null>(null)
  const th = threats.find((x) => x.id === id)
  const item = feed.find((f) => f.id === id)
  if (!th) return null
  const answer = (polarity: 1 | -1) => {
    if (th.kind === 'risk-zone') return
    add(driverObservation(th.kind, th.pos, polarity, polarity === 1 ? 'In-dash: confirmed it is still there' : 'In-dash: passed the spot, nothing there'))
    chime(false)
    setAnswered(polarity)
  }
  const speed = egoSpeed(world, simTime())
  const secs = th.ahead > 0 && speed > 0.5 ? th.ahead / speed : null
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 14 }}
      className={'absolute inset-3 z-20 flex flex-col overflow-hidden ' + PANEL}
      style={{ boxShadow: `inset 0 0 0 1.5px ${STATE[th.state].color}` }}
    >
      <div className="flex items-start gap-4 px-6 pt-5">
        <StateGlyph state={th.state} size={36} night />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[28px] font-semibold">{th.label}</div>
          <div className="mt-1 text-[18px] text-white/65">
            {STATE[th.state].word} · {th.lane} · {th.ahead > 0 ? `${Math.round(th.ahead)} m ahead` : 'behind you'}
            {secs ? ` · ${secs.toFixed(0)} s away` : ''}
          </div>
        </div>
        <button onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.07] hover:bg-white/[0.12]">
          <XIcon size={22} />
        </button>
      </div>
      <div className="mx-6 mt-4 h-2.5 overflow-hidden rounded-full bg-white/[0.08]">
        <div className="h-full rounded-full" style={{ width: `${Math.round(th.confidence * 100)}%`, background: STATE[th.state].color, transition: 'width 400ms' }} />
      </div>
      <div className="mx-6 mt-1.5 flex justify-between text-[15px] text-white/50">
        <span>Fused confidence {Math.round(th.confidence * 100)}%</span>
        <span>{th.sourceCount} independent source{th.sourceCount === 1 ? '' : 's'}</span>
      </div>
      <div className="mx-6 mt-3 min-h-0 flex-1 overflow-y-auto">
        {bySender(th.sources).slice(0, 5).map(({ s, n }) => (
          <div key={s.id} className="flex items-baseline gap-3 border-b border-white/[0.06] py-2 text-[16px]">
            <span className={'h-2.5 w-2.5 shrink-0 rounded-full ' + (s.clear ? 'bg-[#3f7d4e]' : 'bg-[#4aa3ff]')} />
            <span className="min-w-0 flex-1 truncate">
              <span className="text-white/90">{s.who}</span>
              <span className="text-white/50"> · {s.clear ? 'saw nothing' : s.how}</span>
            </span>
            {n > 1 && <span className="shrink-0 rounded-full bg-white/[0.07] px-2 text-[13px] text-white/55">×{n}</span>}
            <span className="shrink-0 text-white/45">{ago(s.ageMs)}</span>
          </div>
        ))}
        {item && (
          <p className="py-2 text-[15px] leading-snug text-white/55">
            {item.tier === 'critical'
              ? 'Warned as critical: confirmed, in your lane, and inside your stopping distance or 8 seconds.'
              : 'Shown as an advisory: not yet critical for your lane and speed.'}
          </p>
        )}
      </div>
      {th.kind !== 'risk-zone' && (
        <div className="flex gap-3 px-6 pb-5 pt-2">
          {answered ? (
            <div className="flex h-14 flex-1 items-center justify-center rounded-[16px] bg-white/[0.06] text-[18px] text-white/80">
              {answered === 1 ? 'Thanks: your confirmation is now evidence' : 'Thanks: “nothing there” is now evidence'}
            </div>
          ) : (
            <>
              <button onClick={() => answer(1)} className="h-14 flex-1 rounded-[16px] bg-[#e0401f]/85 text-[19px] font-semibold text-white hover:bg-[#e0401f]">
                Still there
              </button>
              <button onClick={() => answer(-1)} className="h-14 flex-1 rounded-[16px] bg-white/[0.08] text-[19px] font-semibold text-white/90 hover:bg-white/[0.14]">
                Not there
              </button>
            </>
          )}
        </div>
      )}
    </motion.div>
  )
}

// ---------------------------------------------------------------------------------------------
// Network feed: the messages the engine fused for this route, newest first
// ---------------------------------------------------------------------------------------------

const KIND_WORD: Record<string, string> = {
  pedestrian: 'person',
  pothole: 'pothole',
  barricade: 'barricade',
  'speed-breaker': 'speed breaker',
  debris: 'debris',
  waterlogging: 'water',
  'stalled-vehicle': 'stopped car',
  animal: 'animal',
  manhole: 'open manhole',
  footpath: 'footpath',
  'erratic-vehicle': 'erratic vehicle',
  unknown: 'obstacle',
}

export function NetworkFeed({ limit = 4 }: { limit?: number }) {
  const threats = useSim((s) => s.threats)
  const items = useMemo(() => {
    const all: { key: string; who: string; what: string; age: number; clear: boolean; state: ThreatView['state'] }[] = []
    for (const th of threats) {
      if (th.kind === 'risk-zone' || th.state === 'predicted' || !th.onRoute) continue
      for (const s of th.sources) if (s.ageMs >= 0) all.push({ key: `${th.id}:${s.id}`, who: s.who.replace(/^Car ahead, /, 'Car ahead '), what: KIND_WORD[th.kind] ?? th.kind, age: s.ageMs, clear: s.clear, state: th.state })
    }
    // one line per sender and hazard: the newest message from each
    const seen = new Set<string>()
    return all
      .sort((a, b) => a.age - b.age)
      .filter((it) => {
        const k = `${it.who}|${it.what}|${it.clear}`
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      .slice(0, limit)
  }, [threats, limit])
  return (
    <div className="flex flex-col">
      {items.length === 0 && <div className="py-2 text-[17px] text-white/40">Listening for nearby reports</div>}
      <AnimatePresence initial={false}>
        {items.map((it) => (
          <motion.div
            key={it.key}
            layout
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-baseline gap-2.5 border-b border-white/[0.05] py-1.5 text-[16px] last:border-0"
          >
            <span className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: it.clear ? '#3f7d4e' : STATE[it.state].color }} />
            <span className="min-w-0 flex-1 truncate">
              <span className="text-white/85">{it.who}</span>
              <span className="text-white/50"> · {it.clear ? `no ${it.what}` : it.what}</span>
            </span>
            <span className="shrink-0 text-[14px] text-white/40">{ago(it.age)}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Drive summary at the end of the loop
// ---------------------------------------------------------------------------------------------

/** Each warning's first appearance in the current loop: how far ahead and how many seconds early. */
const driveLog = { loop: 0, warned: new Map<string, { ahead: number; lead: number; label: string; critical: boolean }>() }

function useDriveLog(world: World) {
  const feed = useSim((s) => s.feed)
  const t = useSim((s) => s.t)
  useEffect(() => {
    const loop = loopStart()
    if (driveLog.loop !== loop) {
      driveLog.loop = loop
      driveLog.warned = new Map()
    }
    const speed = Math.max(1, egoSpeed(world, t))
    for (const f of feed as FeedView[]) {
      if (f.tier !== 'critical' && f.tier !== 'advisory') continue
      const prev = driveLog.warned.get(f.id)
      if (!prev) driveLog.warned.set(f.id, { ahead: f.ahead, lead: f.ahead / speed, label: f.threat.label, critical: f.tier === 'critical' })
      else if (f.tier === 'critical') prev.critical = true
    }
  }, [feed, t, world])
  return driveLog
}

export function DriveSummary({ world }: { world: World }) {
  const t = useSim((s) => s.t)
  const log = useDriveLog(world)
  const obs = useEvents((s) => s.observations)
  const threats = useSim((s) => s.threats)
  const show = t > 44.6
  const warned = [...log.warned.values()]
  const earliest = warned.reduce((m, w) => Math.max(m, w.lead), 0)
  const mine = obs.filter((o) => o.sourceId === DRIVER_ID && o.t >= log.loop)
  const confirmedMine = mine.filter((o) => threatForObservation(threats, o.id)?.state === 'confirmed').length
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          className={'absolute inset-3 z-30 flex flex-col justify-center px-8 ' + PANEL}
          style={RING}
        >
          <div className="text-[16px] uppercase tracking-[0.16em] text-white/45">This drive</div>
          <div className="mt-1 text-[30px] font-semibold">{world.scenario.road}</div>
          <div className="mt-6 grid grid-cols-2 gap-4">
            {[
              [String(warned.length), `hazard${warned.length === 1 ? '' : 's'} warned about`],
              [String(warned.filter((w) => w.critical).length), 'reached critical'],
              [earliest ? `${earliest.toFixed(0)} s` : '–', 'earliest warning before reaching it'],
              [String(mine.length), mine.length ? `your report${mine.length === 1 ? '' : 's'}, ${confirmedMine} confirmed` : 'reports from you'],
            ].map(([n, l]) => (
              <div key={l} className="rounded-[18px] bg-white/[0.05] px-5 py-4" style={RING}>
                <div className="text-[44px] font-semibold leading-none" style={{ fontVariationSettings: "'wdth' 92" }}>
                  {n}
                </div>
                <div className="mt-2 text-[17px] text-white/60">{l}</div>
              </div>
            ))}
          </div>
          <div className="mt-5 text-[16px] text-white/45">The scenario replays in a moment.</div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
