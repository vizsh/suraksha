// The 1920 x 720 in-dash display, at its native size. Three panes under a status bar:
// navigation (3D, the route glowing ahead), a driver-assist lane view where every car, person,
// animal and hazard sits in its real lane at its real distance, and the cluster (speed, limit,
// driver attention, what the network knows). Everything on it is read from the simulation.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUpIcon, CloudRainIcon, EyeIcon, MoonIcon, NavigationArrowIcon, SunIcon, WifiHighIcon } from '@phosphor-icons/react'
import { NavCanvas } from '../three/Canvases'
import { LaneCanvas } from './LaneView'
import { egoSpeed, type World } from '../world/scenario'
import { useSim } from '../world/store'
import { simTime } from '../world/clock'
import { useAtmos } from '../world/atmos'
import { useWeather } from '../sense/weather'
import { useFatigue } from '../sense/fatigue'
import { ATTN } from './DriverMonitor'
import { STATE, StateGlyph, alertCopy, topAlert } from './bits'
import { laneOf } from '../engine/relevance'
import { DriveSummary, EvidenceSheet, NetworkFeed, REPORTS, ReportRail, ReportToast, RouteStrip, SettingsButton, SettingsDrawer, VoiceToggle, useDashReport, useDashVoice } from './DashExtras'
import { shownFeed, useDashPrefs } from './dashPrefs'
import { useVoice } from '../sense/voice'
import type { HazardKind } from '../engine/types'

const GLASS = 'rounded-[28px] bg-[linear-gradient(180deg,rgba(255,255,255,0.055),rgba(255,255,255,0.018))]'
const RING = { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.07), 0 30px 60px -30px rgba(0,0,0,0.7)' }
const LIMIT: Record<string, number> = { 'jvlr-night': 60, 'jvlr-cattle': 60, 'asm-monsoon': 40, 'asm-crash': 50, 'orchard-school': 25 }

/** A 30 fps clock for the parts of the dash that move continuously. */
function useFrameTime(fps = 30) {
  const [t, setT] = useState(() => simTime())
  useEffect(() => {
    let raf = 0
    let last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (now - last < 1000 / fps) return
      last = now
      setT(simTime())
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [fps])
  return t
}

export function DashScreen({ world }: { world: World }) {
  const voice = useVoice((v) => v.on)
  const [open, setOpen] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  const [sent, setSent] = useState<{ id: string; label: string } | null>(null)
  const report = useDashReport(world)
  const onReport = useCallback((kind: HazardKind, label: string) => setSent(report(kind, label)), [report])
  useDashVoice(world, voice)

  // keys: P W D S report, V voice, Esc closes. Digits switch surfaces app-wide, so none here.
  const keys = useRef({ onReport })
  useEffect(() => {
    keys.current = { onReport }
  }, [onReport])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      const k = e.key.toLowerCase()
      if (k === 'escape') {
        setOpen(null)
        setSettings(false)
        return
      }
      const rep = REPORTS.find((x) => x.key === k)
      if (rep) keys.current.onReport(rep.kind, rep.label)
      else if (k === 'v') useVoice.getState().toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="relative h-[720px] w-[1920px] overflow-hidden text-[#e9edf1]" style={{ background: 'radial-gradient(120% 140% at 50% 0%, #121a21 0%, #070a0d 60%, #040608 100%)', fontFeatureSettings: '"tnum"' }}>
      <StatusBar world={world} onSettings={() => setSettings((v) => !v)} />
      <div className="absolute inset-x-6 bottom-6 top-[76px] grid grid-cols-[760px_1fr_440px] gap-5">
        <NavPane world={world} onReport={onReport} sent={sent} clearSent={() => setSent(null)} />
        <LanePane world={world} open={open} setOpen={setOpen} />
        <Cluster world={world} />
      </div>
      <AnimatePresence>{settings && <SettingsDrawer onClose={() => setSettings(false)} />}</AnimatePresence>
    </div>
  )
}

function StatusBar({ world, onSettings }: { world: World; onSettings: () => void }) {
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 15_000)
    return () => clearInterval(id)
  }, [])
  const weather = useWeather((s) => s.weather)
  const atmosRain = useAtmos((st) => st.rain)
  const time = world.scenario.time
  const rain = atmosRain || !!world.scenario.rain
  const linked = useSim((s) => s.feed.length)
  const ist = clock.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })
  const Icon = rain ? CloudRainIcon : time === 'night' ? MoonIcon : SunIcon
  return (
    <div className="absolute inset-x-8 top-0 flex h-[64px] items-center gap-6 text-[22px]">
      <span className="font-semibold tracking-tight" style={{ fontVariationSettings: "'wdth' 100" }}>
        {ist}
      </span>
      <span className="flex items-center gap-2 text-white/70">
        <Icon size={24} />
        {weather ? `${Math.round(weather.temperature)}°` : rain ? 'Rain' : ''}
      </span>
      <span className="flex-1 truncate text-center text-[20px] text-white/55">{world.scenario.road}</span>
      <span className="flex items-center gap-2.5 rounded-full bg-white/[0.06] px-4 py-1.5 text-[18px] text-white/80">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4aa3ff] opacity-60" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#4aa3ff]" />
        </span>
        SuRaksha Mesh{linked ? ` · ${linked} on route` : ''}
      </span>
      <VoiceToggle />
      <SettingsButton onOpen={onSettings} />
      <WifiHighIcon size={26} className="text-white/70" />
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------------------------

function NavPane({ world, onReport, sent, clearSent }: { world: World; onReport: (kind: HazardKind, label: string) => void; sent: { id: string; label: string } | null; clearSent: () => void }) {
  const t = useSim((s) => s.t)
  const egoS = world.egoS[Math.min(world.egoS.length - 1, Math.round(t / 0.05))]
  const remaining = Math.max(0, world.sStart + 760 - egoS)
  const eta = new Date(Date.now() + (remaining / 8.3) * 1000)
  const etaStr = eta.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })
  const road = world.scenario.road.split(',')[0]
  return (
    <section className={'relative overflow-hidden ' + GLASS} style={RING}>
      <NavCanvas world={world} className="absolute inset-0" />
      {/* depth: the map fades into the glass at the top, as navigation displays do */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#06090c] to-transparent" />
      <div className="absolute left-5 top-5 flex items-center gap-4 rounded-[22px] bg-[#0b1218]/85 py-3.5 pl-4 pr-6 backdrop-blur-md" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)' }}>
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#4aa3ff] text-[#06121f]">
          <ArrowUpIcon size={34} weight="bold" />
        </span>
        <span className="leading-tight">
          <span className="block text-[30px] font-semibold tracking-tight">{remaining > 1000 ? `${(remaining / 1000).toFixed(1)} km` : `${Math.round(remaining / 10) * 10} m`}</span>
          <span className="block max-w-[420px] truncate text-[19px] text-white/65">Continue on {road}</span>
        </span>
      </div>
      <div className="absolute left-5 top-[118px]">
        <RouteStrip world={world} />
      </div>
      <div className="absolute right-5 top-[118px]">
        <ReportRail onReport={onReport} />
      </div>
      <div className="absolute bottom-[100px] left-5">
        <ReportToast sent={sent} onDone={clearSent} />
      </div>
      <div className="absolute inset-x-5 bottom-5 flex items-center justify-between rounded-[22px] bg-[#0b1218]/85 px-6 py-3.5 text-[20px] backdrop-blur-md" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)' }}>
        <span>
          <span className="text-[26px] font-semibold">{etaStr}</span>
          <span className="ml-2 text-white/55">arrival</span>
        </span>
        <span className="text-white/65">{Math.max(1, Math.round(remaining / 8.3 / 60))} min</span>
        <span className="text-white/65">{(remaining / 1000).toFixed(1)} km</span>
        <NavigationArrowIcon size={24} className="text-[#4aa3ff]" weight="fill" />
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------
// Driver-assist lane view (3D, in LaneView.tsx)
// ---------------------------------------------------------------------------------------------

function LanePane({ world, open, setOpen }: { world: World; open: string | null; setOpen: (id: string | null) => void }) {
  const t = useSim((s) => s.t)
  const alerts = useDashPrefs((p) => p.alerts)
  const feed = useSim((s) => s.feed)
  const advice = world.scenario.advice.find((a) => t > a.t0 && t < a.t1)
  const ring = advice?.toward === 'stop' ? '#e0401f' : advice?.toward === 'slow' ? '#d19a1c' : '#4aa3ff'
  return (
    <section className={'relative overflow-hidden ' + GLASS} style={RING}>
      {/* the road ahead in 3D: every car, person and animal in its lane, hazards pinned where they are */}
      <LaneCanvas world={world} onOpen={setOpen} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-[#0a0f14] to-transparent" />
      <div className="absolute left-6 top-5 z-10 text-[18px] uppercase tracking-[0.16em] text-white/45">Road ahead</div>
      <div className="absolute inset-x-6 top-14 z-10">
        <AlertCard onOpen={setOpen} />
      </div>
      <AnimatePresence>{open && <EvidenceSheet key={open} id={open} world={world} onClose={() => setOpen(null)} />}</AnimatePresence>
      <DriveSummary world={world} />
      <AnimatePresence>
        {advice && !open && (alerts === 'all' || feed.some((f) => f.tier === 'critical')) && (
          <motion.div
            key={advice.text}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute inset-x-6 bottom-5 z-10 text-balance rounded-[20px] bg-[#0b1218]/90 px-5 py-3 text-center text-[20px] leading-snug text-white/90"
            style={{ boxShadow: `inset 0 0 0 1.5px ${ring}b3` }}
          >
            {advice.text}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

function AlertCard({ onOpen }: { onOpen: (id: string) => void }) {
  const feed = useSim((s) => s.feed)
  const alerts = useDashPrefs((p) => p.alerts)
  const top = topAlert(shownFeed(feed, alerts))
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {top && (
        <motion.div
          key={top.id + top.threat.state + top.tier}
          initial={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          onClick={() => onOpen(top.id)}
          role="button"
          aria-label={`${alertCopy(top).title}: show the evidence`}
          className="flex cursor-pointer items-center gap-4 rounded-[22px] px-5 py-4"
          style={{
            background: `linear-gradient(90deg, ${STATE[top.threat.state].color}40, ${STATE[top.threat.state].color}00 60%), rgba(10,15,20,0.93)`,
            backdropFilter: 'blur(14px)',
            boxShadow: `inset 0 0 0 ${top.tier === 'critical' ? 2 : 1}px ${STATE[top.threat.state].color}`,
          }}
        >
          <StateGlyph state={top.threat.state} size={38} night />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[30px] font-semibold" style={{ fontVariationSettings: "'wdth' 92" }}>
              {alertCopy(top).title}
            </span>
            <span className="block truncate text-[20px] text-white/70" style={{ fontVariantNumeric: 'tabular-nums' }}>{alertCopy(top).detail}</span>
          </span>
          <span className="shrink-0 rounded-full bg-white/[0.08] px-3 py-1 text-[15px] text-white/70">Why?</span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ---------------------------------------------------------------------------------------------
// Cluster
// ---------------------------------------------------------------------------------------------

function Cluster({ world }: { world: World }) {
  const t = useFrameTime(15)
  const feed = useSim((s) => s.feed)
  const speed = Math.max(0, Math.round(egoSpeed(world, t) * 3.6))
  const limit = LIMIT[world.scenario.id] ?? 50
  const lane = laneOf(world.egoLane(t))
  const confirmed = feed.filter((f) => f.threat.state === 'confirmed').length
  const possible = feed.filter((f) => f.threat.state === 'potential' || f.threat.state === 'noticed').length
  const f = useFatigue()
  const a = f.status === 'running' ? ATTN[f.face ? f.attention : 'calibrating'] : null
  const R = 150
  const frac = Math.min(1, speed / 100)
  const arc = (k: number) => {
    const ang = Math.PI * (0.8 + 1.4 * k)
    return [200 + R * Math.cos(ang), 190 + R * Math.sin(ang)]
  }
  const [x0, y0] = arc(0)
  const [x1, y1] = arc(frac)
  const [xe, ye] = arc(1)
  return (
    <section className={'flex flex-col gap-4 p-5 ' + GLASS} style={RING}>
      <div className="relative h-[236px]">
        <svg viewBox="0 0 400 300" className="absolute inset-0 h-full w-full">
          <path d={`M${x0} ${y0} A${R} ${R} 0 1 1 ${xe} ${ye}`} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={14} strokeLinecap="round" />
          <path d={`M${x0} ${y0} A${R} ${R} 0 ${frac > 0.715 ? 1 : 0} 1 ${x1} ${y1}`} fill="none" stroke={speed > limit ? '#e0401f' : '#4aa3ff'} strokeWidth={14} strokeLinecap="round" style={{ transition: 'stroke 300ms' }} />
        </svg>
        <div className="absolute inset-x-0 top-[70px] text-center">
          <div className="text-[92px] font-semibold leading-none tracking-tight" style={{ fontVariationSettings: "'wdth' 90" }}>
            {speed}
          </div>
          <div className="mt-1.5 text-[20px] text-white/55">km/h · lane {lane}</div>
        </div>
        <div className="absolute right-0 top-0 grid h-[76px] w-[76px] place-items-center rounded-full bg-white text-[34px] font-bold text-[#111]" style={{ boxShadow: 'inset 0 0 0 8px #d32f2f' }} aria-label={`Speed limit ${limit}`}>
          {limit}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-[18px] bg-white/[0.04] px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.06)' }}>
          <div className="flex items-center gap-2 text-[14px] uppercase tracking-[0.14em] text-white/45">
            <EyeIcon size={16} />
            Driver
          </div>
          <div className="mt-1 truncate text-[22px] font-medium" style={{ color: a?.color ?? 'rgba(233,237,241,0.5)' }}>
            {a ? (f.attention === 'eyes-off-road' || f.attention === 'looking-down' ? `${a.word}, ${f.offFor.toFixed(1)} s` : a.word) : 'Monitor off'}
          </div>
        </div>
        <div className="rounded-[18px] bg-white/[0.04] px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.06)' }}>
          <div className="text-[14px] uppercase tracking-[0.14em] text-white/45">On route</div>
          <div className="mt-1 flex items-baseline gap-3 text-[16px] text-white/60">
            <span>
              <span className="text-[30px] font-semibold leading-none" style={{ color: confirmed ? STATE.confirmed.color : 'rgba(233,237,241,0.9)' }}>{confirmed}</span> confirmed
            </span>
            <span>
              <span className="text-[30px] font-semibold leading-none" style={{ color: possible ? STATE.potential.color : 'rgba(233,237,241,0.9)' }}>{possible}</span> possible
            </span>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-[18px] bg-white/[0.04] px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.06)' }}>
        <div className="flex items-center justify-between text-[14px] uppercase tracking-[0.14em] text-white/45">
          <span>Network, live</span>
          <span className="normal-case tracking-normal text-white/35">cars, phones, cameras</span>
        </div>
        <div className="mt-1.5">
          <NetworkFeed limit={4} />
        </div>
      </div>
    </section>
  )
}
