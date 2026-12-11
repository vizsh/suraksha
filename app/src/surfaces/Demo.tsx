// "How it works" overlay on the city twin: the narrated walkthrough's captions, a panel of the real
// figures for each step, the chapter bar and the controls (voice, mute, pause, back, skip, leave).
// Every figure is computed from the scenario and the engine (world/howItWorks.ts), never typed in.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowCounterClockwiseIcon,
  CaretLeftIcon,
  CaretRightIcon,
  PauseIcon,
  PlayIcon,
  SlidersHorizontalIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useDemo } from "../world/demo";
import {
  BEATS,
  CHAPTERS,
  STAGES,
  beatText,
  chapterIndex,
  firstBeatOf,
  hazardName,
  type Panel,
} from "../world/demoScript";
import {
  egoAt,
  kmh,
  payloadBytes,
  reportPayload,
  secs,
  speedOf,
  accelOf,
  two,
  type StoryFacts,
} from "../world/howItWorks";
import { useSim } from "../world/store";
import { sampleAgents, type World } from "../world/scenario";
import { toLatLon } from "../world/corridor";
import { englishVoices, onVoices, voiceLabel } from "../sense/narrator";
import { AlertCapsule } from "../product/bits";

const EASE = [0.22, 1, 0.36, 1] as const;
const WIDE = { fontVariationSettings: "'wdth' 115" } as const;
const CHROME = "bg-[#0d1113]/88 text-clay";

export function DemoOverlay() {
  const d = useDemo();
  const world = useSim((s) => s.world);
  const [idle, setIdle] = useState(false);
  const [figures, setFigures] = useState(false);
  const beat = BEATS[d.index];
  const f = d.facts;
  const ci = chapterIndex(beat.chapter);

  useEffect(() => {
    let timer = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2600);
    };
    const onKey = (e: KeyboardEvent) => {
      const s = useDemo.getState();
      const inSelect = (e.target as HTMLElement | null)?.tagName === "SELECT";
      if (e.key === "Escape") s.stop();
      else if (inSelect) return;
      else if (e.key === " ") {
        e.preventDefault();
        s.togglePause();
      } else if (e.key === "ArrowRight") s.next();
      else if (e.key === "ArrowLeft") s.back();
      else if (e.key === "m" || e.key === "M") s.toggleMute();
      else return;
      wake();
    };
    wake();
    window.addEventListener("pointermove", wake);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className={"absolute inset-0 z-40 " + (idle ? "cursor-none" : "")} style={{ pointerEvents: "none" }}>
      {/* a soft fade under the captions so they read on any frame */}
      <div className="absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-[#050607]/85 via-[#050607]/45 to-transparent" />
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#050607]/55 to-transparent" />

      <TopBar
        idle={idle}
        chapter={d.loading ? "Loading the story" : `${String(ci + 1).padStart(2, "0")}  ${CHAPTERS[ci].title}`}
        figures={figures}
        onFigures={() => setFigures((v) => !v)}
      />

      {beat.alert && f && !d.loading && (
        <div className="absolute left-1/2 top-20 -translate-x-1/2 md:left-[calc((100%-380px)/2)] md:top-24">
          <AlertCapsule night large />
        </div>
      )}

      {f && world && !d.loading && (
        <aside
          className={
            "pointer-events-auto absolute right-3 top-[68px] flex max-h-[38dvh] w-[calc(100%-24px)] flex-col overflow-hidden md:right-5 md:top-20 md:max-h-[calc(100dvh-260px)] md:w-[360px] " +
            CHROME +
            (figures ? "" : " hidden md:flex")
          }
          style={{ boxShadow: "inset 0 0 0 1px rgba(231,227,217,0.14)" }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={beat.panel}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.4, ease: EASE }}
              className="min-h-0 flex-1 overflow-auto px-4 pb-3 pt-3.5"
            >
              <PanelBody id={beat.panel} f={f} world={world} />
            </motion.div>
          </AnimatePresence>
          <div className="border-t border-white/10 px-4 py-2 text-[10.5px] text-clay/55">
            Simulated scenario; figures computed live by the engine.
          </div>
        </aside>
      )}

      <div className="absolute inset-x-0 bottom-0 px-4 pb-4 md:px-8 md:pb-6">
        <div className="mb-4 min-h-[5.5rem] max-w-[64ch] md:mb-5 md:min-h-[6.5rem]">
          <AnimatePresence mode="wait">
            {f && !d.loading ? (
              <motion.p
                key={beat.id + d.beatStart}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.5, ease: EASE }}
                className="text-pretty text-[clamp(16px,1.55vw,22px)] font-medium leading-snug text-white"
                style={{ textShadow: "0 1px 12px rgba(5,6,7,0.6)" }}
              >
                {beatText(beat, f)}
              </motion.p>
            ) : (
              <motion.p key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[16px] text-white/70">
                Setting the scene: JVLR at night.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <ChapterBar />
      </div>

      {d.done && <EndCard />}
    </div>
  );
}

// ---------- controls ----------

function TopBar({ idle, chapter, figures, onFigures }: { idle: boolean; chapter: string; figures: boolean; onFigures: () => void }) {
  const d = useDemo();
  return (
    <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 px-3 pt-3 md:px-5 md:pt-4">
      <div className="min-w-0 pl-1">
        <div className="text-[16px] font-semibold leading-tight text-white md:text-[18px]" style={WIDE}>
          <span className="sm:hidden">How it works</span>
          <span className="hidden sm:inline">How SuRaksha Mesh works</span>
        </div>
        <div className="figures mt-0.5 truncate text-[11px] text-white/60">{chapter}</div>
      </div>
      <div
        className={
          "pointer-events-auto flex shrink-0 items-center transition-opacity duration-500 " +
          CHROME +
          (idle && !d.paused && !d.done ? " opacity-40" : " opacity-100")
        }
        style={{ boxShadow: "inset 0 0 0 1px rgba(231,227,217,0.14)" }}
      >
        <IconButton label="Back (Left arrow)" onClick={d.back}>
          <CaretLeftIcon size={16} weight="bold" />
        </IconButton>
        <IconButton label={d.paused ? "Play (Space)" : "Pause (Space)"} onClick={d.togglePause}>
          {d.paused ? <PlayIcon size={16} weight="fill" /> : <PauseIcon size={16} weight="fill" />}
        </IconButton>
        <IconButton label="Skip to the next part (Right arrow)" onClick={d.next}>
          <CaretRightIcon size={16} weight="bold" />
        </IconButton>
        <span className="mx-1 h-5 w-px bg-white/15" />
        <IconButton label={d.muted ? "Turn the voice on (M)" : "Mute the voice (M)"} onClick={d.toggleMute} pressed={!d.muted}>
          {d.muted ? <SpeakerSlashIcon size={16} weight="bold" /> : <SpeakerHighIcon size={16} weight="bold" />}
        </IconButton>
        <VoicePicker />
        <span className="md:hidden">
          <IconButton label={figures ? "Hide the figures" : "Show the figures"} onClick={onFigures} pressed={figures}>
            <SlidersHorizontalIcon size={16} weight="bold" />
          </IconButton>
        </span>
        <span className="mx-1 h-5 w-px bg-white/15" />
        <button onClick={d.stop} className="flex items-center gap-1.5 px-3 py-2 text-[12.5px] text-clay/85 hover:text-white" title="Leave (Esc)">
          <XIcon size={14} weight="bold" />
          <span className="hidden sm:inline">Leave</span>
        </button>
      </div>
    </div>
  );
}

function IconButton({ label, onClick, children, pressed }: { label: string; onClick: () => void; children: ReactNode; pressed?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className="flex h-9 w-9 items-center justify-center text-clay/85 transition-colors hover:bg-white/10 hover:text-white"
    >
      {children}
    </button>
  );
}

function VoicePicker() {
  const voice = useDemo((s) => s.voice);
  const muted = useDemo((s) => s.muted);
  const setVoice = useDemo((s) => s.setVoice);
  const [voices, setVoices] = useState(() => englishVoices());
  useEffect(() => onVoices(() => setVoices(englishVoices())), []);
  if (!voices.length) return null;
  const value = voices.some((v) => v.voiceURI === voice) ? voice! : voices[0].voiceURI;
  return (
    <label className="hidden items-center sm:flex" title="Narrator voice">
      <span className="sr-only">Narrator voice</span>
      <select
        value={value}
        onChange={(e) => setVoice(e.target.value)}
        disabled={muted}
        className="max-w-[190px] cursor-pointer truncate bg-transparent py-2 pl-1 pr-2 text-[12px] text-clay/85 outline-none hover:text-white disabled:opacity-40"
      >
        {voices.map((v) => (
          <option key={v.voiceURI} value={v.voiceURI} className="bg-[#0d1113] text-clay">
            {voiceLabel(v)}
          </option>
        ))}
      </select>
    </label>
  );
}

function ChapterBar() {
  const index = useDemo((s) => s.index);
  const goChapter = useDemo((s) => s.goChapter);
  const ready = useDemo((s) => !s.loading && !!s.facts);
  const ci = chapterIndex(BEATS[index].chapter);
  return (
    <div className="pointer-events-auto grid grid-cols-8 gap-1">
      {CHAPTERS.map((c, i) => {
        const first = firstBeatOf(i);
        const count = BEATS.filter((b) => b.chapter === c.id).length;
        const fill = i < ci ? 1 : i > ci ? 0 : (index - first + 1) / count;
        return (
          <button key={c.id} onClick={() => ready && goChapter(i)} className="group text-left" title={`Go to: ${c.title}`}>
            <span className="block h-[3px] bg-white/20">
              <motion.span
                className="block h-full bg-[#7fb6e6]"
                initial={false}
                animate={{ width: `${fill * 100}%` }}
                transition={{ duration: 0.6, ease: EASE }}
              />
            </span>
            <span
              className={
                "mt-1.5 hidden truncate text-[11px] transition-colors md:block " +
                (i === ci ? "text-white" : "text-white/45 group-hover:text-white/80")
              }
            >
              {c.title}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function EndCard() {
  const replay = useDemo((s) => s.replay);
  const stop = useDemo((s) => s.stop);
  const f = useDemo((s) => s.facts);
  if (!f) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
      className={"pointer-events-auto absolute left-1/2 top-1/2 w-[min(440px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 p-6 md:left-[calc((100%-380px)/2)] md:w-[min(440px,calc(100%-420px))] " + CHROME}
      style={{ boxShadow: "inset 0 0 0 1px rgba(231,227,217,0.18)" }}
    >
      <div className="text-[22px] font-semibold leading-tight" style={WIDE}>
        Warned {secs(f.lead)} s before its own camera could see
      </div>
      <p className="mt-2 text-[13.5px] leading-relaxed text-clay/75">
        Two cars that happened to pass, a report of about 350 bytes each, and a cloud that weighs the evidence. Your car was
        told while the person was still hidden behind the bus.
      </p>
      <div className="mt-5 flex gap-2">
        <button onClick={replay} className="flex items-center gap-2 bg-clay px-4 py-2 text-[13px] font-medium text-ink hover:bg-white">
          <ArrowCounterClockwiseIcon size={14} weight="bold" />
          Watch again
        </button>
        <button onClick={stop} className="px-4 py-2 text-[13px] text-clay/85 hover:text-white" style={{ boxShadow: "inset 0 0 0 1px rgba(231,227,217,0.3)" }}>
          Back to the twin
        </button>
      </div>
    </motion.div>
  );
}

// ---------- the figures panel ----------

function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-2">
      <div className="text-[15px] font-semibold leading-tight text-white" style={{ fontVariationSettings: "'wdth' 112" }}>
        {children}
      </div>
      {sub && <div className="mt-0.5 text-[11.5px] leading-snug text-clay/60">{sub}</div>}
    </div>
  );
}

/** A worked figure: who, then the sum in full. */
function Calc({ who, expr, note }: { who: ReactNode; expr: ReactNode; note?: ReactNode }) {
  return (
    <div className="border-t border-white/10 py-[7px]">
      <div className="text-[12.5px] text-clay/70">{who}</div>
      <div className="figures mt-0.5 text-[12px] text-clay">{expr}</div>
      {note && <div className="mt-0.5 text-[11px] leading-snug text-clay/50">{note}</div>}
    </div>
  );
}

function Row({ k, v, note }: { k: ReactNode; v: ReactNode; note?: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 border-t border-white/10 py-[7px]">
      <span className="text-[12.5px] text-clay/70">{k}</span>
      <span className="text-right text-[12.5px] text-clay">{v}</span>
      {note && <span className="col-span-2 mt-0.5 text-[11px] leading-snug text-clay/50">{note}</span>}
    </div>
  );
}

const Fig = ({ children }: { children: ReactNode }) => <span className="figures">{children}</span>;
const Note = ({ children }: { children: ReactNode }) => <p className="mt-2 text-[11px] leading-snug text-clay/50">{children}</p>;

/** The live second of the story, refreshed with the store (six times a second). */
function useT() {
  return useSim((s) => s.t);
}

function ThresholdBar({ f, value, sources }: { f: StoryFacts; value: number; sources: number }) {
  const th = f.thresholds;
  // [value, label, row, anchor]
  const marks: [number, string, number, string][] = [
    [th.potential, "possible", 0, "translateX(-50%)"],
    [th.confirm, "confirmed, 2+ sources", 1, "translateX(-50%)"],
    [th.strong, "confirmed alone", 0, "translateX(-100%)"],
  ];
  const color = value >= th.confirm && sources >= 2 ? "#e0401f" : value >= th.potential ? "#d19a1c" : "#8a8f8c";
  return (
    <div className="mt-3">
      <div className="relative h-2 bg-white/10">
        <motion.div className="absolute inset-y-0 left-0" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${value * 100}%` }} transition={{ duration: 0.9, ease: EASE }} />
        {marks.map(([m]) => (
          <span key={m} className="absolute -top-1 h-4 w-px bg-clay/70" style={{ left: `${m * 100}%` }} />
        ))}
      </div>
      <div className="relative mt-1 h-8 text-[10px] text-clay/55">
        {marks.map(([m, label, row, anchor]) => (
          <span key={m} className="absolute whitespace-nowrap" style={{ left: `${m * 100}%`, top: row * 14, transform: anchor }}>
            <span className="figures">{m}</span> {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function PanelBody({ id, f, world }: { id: Panel; f: StoryFacts; world: World }) {
  const t = useT();
  const payload = useMemo(() => reportPayload(f, world), [f, world]);
  const bytes = payloadBytes(payload);
  const scoutKmh = kmh(speedOf(world, "scout", Math.max(0, t)));
  const egoKmh = kmh(speedOf(world, "ego", Math.max(0, t)));
  const counts = useMemo(() => {
    const all = sampleAgents(world, f.first.at);
    const vehicles = all.filter((a) => a.kind !== "ped" && a.kind !== "cone" && a.kind !== "cow");
    return { vehicles: vehicles.length, connected: vehicles.filter((a) => a.connected).length };
  }, [world, f]);
  const [a, b] = f.atSecond.sources;

  switch (id) {
    case "twin":
      return (
        <>
          <Title sub="Every vehicle, signal and report here runs on the same engine as the in-car app.">The digital twin</Title>
          <Row k="Map" v="Powai, Mumbai" note="Buildings and roads from OpenStreetMap" />
          <Row k="Buildings" v={<Fig>{world.data.buildings.length.toLocaleString("en-IN")}</Fig>} />
          <Row k="Road segments" v={<Fig>{world.data.roads.length.toLocaleString("en-IN")}</Fig>} />
          <Row k="Vehicles simulated" v={<Fig>{counts.vehicles}</Fig>} />
          <Row k="Connected to SuRaksha" v={<Fig>{counts.connected}</Fig>} note="About one car in three, a realistic early fleet" />
          <Row k="Scenario second" v={<Fig>{t.toFixed(1)}</Fig>} />
        </>
      );
    case "cast":
      return (
        <>
          <Title sub={`${f.road}, at night`}>On the road</Title>
          <Row k="Bus" v="stopped at the kerb" />
          <Row k="Person" v={`about to cross ${f.first.note ?? ""}`.trim()} note="Hidden by the bus from every car behind it" />
          <Row k="Car ahead" v={<Fig>{f.first.sourceId}</Fig>} note={<><Fig>{scoutKmh}</Fig> km/h, connected</>} />
          <Row k="Your car" v={<Fig>{f.own.sourceId}</Fig>} note={<><Fig>{egoKmh}</Fig> km/h, connected</>} />
        </>
      );
    case "car":
      return (
        <>
          <Title sub="A production SUV. Nothing is added to it.">The car ahead</Title>
          <Row k="Plate" v={<Fig>{f.first.sourceId}</Fig>} />
          <Row k="Speed" v={<><Fig>{scoutKmh}</Fig> km/h</>} />
          <Row k="Cameras" v={<><Fig>5</Fig> (front, 4 surround)</>} />
          <Row k="Radar" v="77 GHz, front" />
          <Row k="Motion" v="IMU, wheel speed, steering" />
          <Row k="Position and link" v="GNSS, 4G/5G" />
        </>
      );
    case "cams":
      return (
        <>
          <Title sub="Typical hardware on cars sold in India today">Cameras</Title>
          <Row k="Front camera" v={<><Fig>1080p</Fig>, <Fig>30</Fig> fps</>} />
          <Row k="360° cameras" v={<><Fig>4</Fig>, fisheye</>} note="Grille, both mirrors, tailgate" />
          <Row k="Analysed" v="on the car, every frame" />
          <Row k="Frames kept or sent" v="none" note="Each frame is analysed and dropped" />
        </>
      );
    case "radar":
      return (
        <>
          <Title sub="Typical hardware">Radar</Title>
          <Row k="Band" v={<><Fig>77</Fig> GHz FMCW</>} />
          <Row k="Range" v={<>about <Fig>200</Fig> m</>} />
          <Row k="Measures" v="distance, closing speed, angle" />
          <Row k="Works in" v="rain, fog, dark" />
        </>
      );
    case "motion":
      return (
        <>
          <Title sub="Already used by ABS, ESP and the airbags">Motion sensors</Title>
          <Row k="IMU" v={<><Fig>6</Fig>-axis, <Fig>50</Fig> to <Fig>100</Fig> Hz</>} />
          <Row k="Car ahead, now" v={<><Fig>{accelOf(world, "scout", Math.max(0, t)).toFixed(1)}</Fig> m/s²</>} note="Longitudinal acceleration, live" />
          <Row k="Wheel speed" v={<><Fig>4</Fig> sensors</>} />
          <Row k="Steering angle" v="on the column" />
          <Row k="Reveals" v="hard braking, swerves, jolts" />
        </>
      );
    case "position": {
      const sc = sampleAgents(world, Math.max(0, t)).find((x) => x.id === "scout");
      const ll = sc ? toLatLon(world.data, sc.x, sc.z) : { lat: f.lat, lon: f.lon };
      return (
        <>
          <Title>Position and link</Title>
          <Row k="GNSS" v={<><Fig>1</Fig> fix a second</>} note={<>Within about <Fig>2.5</Fig> m</>} />
          <Row k="Car ahead, now" v={<Fig>{ll.lat.toFixed(6)}, {ll.lon.toFixed(6)}</Fig>} />
          <Row k="Modem" v="4G/5G telematics unit" />
          <Row k="Data a month" v={<>about <Fig>3.2</Fig> MB</>} note="All of a car's reports, in a typical month" />
        </>
      );
    }
    case "network":
      return (
        <>
          <Title>Inside the car</Title>
          <Row k="Wiring" v="CAN bus" note={<><Fig>500</Fig> kbit/s, every sensor already on it</>} />
          <Row k="Runs SuRaksha" v="the head unit" />
          <Row k="New hardware" v="none" />
          <Row k="No camera in the car" v="phone or dashcam" note="The same detector runs on a phone's GPU" />
        </>
      );
    case "live": {
      const e = egoAt(world, Math.max(0, t), f.kind, f.atSecond.state, f.atSecond.pos);
      return (
        <>
          <Title sub="Playing">Live</Title>
          <Row k="Scenario second" v={<Fig>{t.toFixed(1)}</Fig>} />
          <Row k="Car ahead" v={<><Fig>{scoutKmh}</Fig> km/h</>} />
          <Row k="Your car" v={<><Fig>{egoKmh}</Fig> km/h</>} />
          <Row k="Your car to the person" v={<><Fig>{Math.max(0, Math.round(e.ahead))}</Fig> m</>} />
        </>
      );
    }
    case "detector":
      return (
        <>
          <Title sub="On the car's head unit, or the phone">On-device detection</Title>
          <Row k="Model" v="EfficientDet-Lite0, int8" note="MediaPipe object detector" />
          <Row k="Time per frame" v={<>about <Fig>28</Fig> ms</>} note="On a phone GPU" />
          <Row k="Objects" v="every frame" />
          <Row k="Road surface" v={<>every <Fig>1.5</Fig> s</>} note="CLIP ViT-B/32 compares the road with 'clear road'" />
          <Row k="Report an object after" v={<><Fig>{f.gate.minHits}</Fig> sightings in <Fig>{f.gate.windowMs / 1000}</Fig> s</>} />
          <Row
            k="Report road damage after"
            v={<><Fig>{f.gate.minChecks}</Fig> checks in a row</>}
            note={<>Each at least <Fig>{Math.round(f.gate.minProb * 100)}</Fig>% and <Fig>{Math.round(f.gate.margin * 100)}</Fig> points over clear road</>}
          />
          <Row k="Then at most" v={<>one per type per <Fig>{f.gate.cooldownMs / 1000}</Fig> s</>} />
          <Row k="This sighting" v={<>person <Fig>{f.first.conf.toFixed(2)}</Fig></>} note={<>At second <Fig>{f.first.at.toFixed(1)}</Fig></>} />
        </>
      );
    case "payload":
      return (
        <>
          <Title sub="The fields of this report, with this moment's values">The report</Title>
          <pre className="figures mt-1 overflow-x-auto bg-black/30 p-3 text-[11px] leading-relaxed text-clay/90">{JSON.stringify(payload, null, 1).replace(/\n\s*/g, "\n  ").replace("\n  }", "\n}")}</pre>
          <Row k="As text" v={<><Fig>{bytes}</Fig> bytes</>} />
          <Row k="On the wire" v={<>about <Fig>350</Fig> bytes</>} note="With the signature and MQTT framing" />
        </>
      );
    case "transparency":
      return (
        <>
          <Title>What leaves the car</Title>
          <Row k="Leaves" v={<>this report, about <Fig>350</Fig> B</>} />
          <Row k="Stays" v="video frames" note="Analysed on the car, then dropped" />
          <Row k="Nothing found" v="nothing sent" />
          <Row k="Photos" v="only by choice" note="When a person reports something themselves" />
          <Row k="A month of driving" v={<>about <Fig>3.2</Fig> MB</>} />
          <Note>Reports are signed in the production design (IEEE 1609.2 style certificates). This prototype does not sign them yet.</Note>
        </>
      );
    case "uplink":
      return (
        <>
          <Title>Car to cloud</Title>
          <Row k="Network" v="4G/5G, nearest cell" />
          <Row k="Protocol" v="MQTT over TLS" />
          <Row k="Delivery" v="at least once (QoS 1)" note="A resend can arrive twice; ingest drops the copy" />
          <Row k="Typical delay" v={<><Fig>0.1</Fig> to <Fig>1</Fig> s</>} />
          <Row k="Size" v={<>about <Fig>350</Fig> B</>} />
        </>
      );
    case "host":
      return (
        <>
          <Title>The SuRaksha cloud</Title>
          <Row k="Hosted in" v="India" note="Data stays under the DPDP Act" />
          <Row k="Split by" v="map area" note="Each area's reports are fused together, so the system grows city by city" />
          <div className="mt-2 border-t border-white/10 pt-2">
            {STAGES.map((s, i) => (
              <div key={s.id} className="flex items-baseline gap-2 py-0.5 text-[12px] text-clay/80">
                <span className="figures w-5 text-[10px] text-[#7fb6e6]">{String(i + 1).padStart(2, "0")}</span>
                {s.title}
              </div>
            ))}
          </div>
        </>
      );
    case "ingest":
      return (
        <>
          <Title sub="Stage 1">Ingest</Title>
          <Row k="Broker" v="MQTT" />
          <Row k="Identity" v="device certificate" note="With rotating IDs, so a car cannot be followed" />
          <Row k="Trust" v="reputation per device" note="Reports that keep proving wrong count for less" />
          <Row k="Duplicates" v="dropped" />
        </>
      );
    case "match":
      return (
        <>
          <Title sub="Stage 2">Map matching</Title>
          <Row k="Reported fix" v={<Fig>{f.lat.toFixed(6)}, {f.lon.toFixed(6)}</Fig>} />
          <Row k="Road" v={f.road} />
          <Row k="Along the route" v={<><Fig>{f.s.toFixed(1)}</Fig> m</>} />
          <Row k="Across" v={<><Fig>{Math.abs(f.offset).toFixed(1)}</Fig> m {f.offset < 0 ? "left" : "right"}</>} note="At the kerb, where the bus stands" />
          <Row k="Lanes it matters to" v="all" note="A person crossing affects every lane" />
        </>
      );
    case "associate":
      return (
        <>
          <Title sub="Stage 3">Association</Title>
          <Row k="Same kind" v={f.kind} />
          <Row k="Same place" v={<>within <Fig>{f.radius}</Fig> m</>} />
          <Row k="Same time" v={<>within <Fig>{f.movingGapS}</Fig> s</>} note="For things that move; a pothole keeps for weeks" />
          <Row k="Evidence fades" v={<>half-life <Fig>{f.halfLifeS}</Fig> s</>} note="A person moves on; old sightings count for less" />
        </>
      );
    case "fuse1": {
      const s = f.atFirst.sources[0];
      return (
        <>
          <Title sub="Stage 4">Fusion</Title>
          <div className="figures mt-1 bg-black/30 px-3 py-2 text-[11px] leading-relaxed text-clay/90">weight = reliability × confidence × reputation × fade</div>
          <Calc who={s.who} expr={<>{two(s.reliability)} × {two(s.conf)} × 1 × {s.fade.toFixed(3)} = {s.weight.toFixed(3)}</>} />
          <Row k="State" v={<span className="text-[#e7b54a]">possible</span>} note={<>At least <Fig>{f.thresholds.potential}</Fig>; one source cannot confirm unless it reaches <Fig>{f.thresholds.strong}</Fig></>} />
          <ThresholdBar f={f} value={f.atFirst.confidence} sources={1} />
        </>
      );
    }
    case "fuse2":
      return (
        <>
          <Title sub="Stage 4, a second source">Fusion</Title>
          <Calc who={a.who} expr={<>{two(a.reliability)} × {two(a.conf)} × 1 × {a.fade.toFixed(3)} = {a.weight.toFixed(3)}</>} note={<>Faded a little in <Fig>{secs(f.second.at - f.first.at)}</Fig> s</>} />
          {b && <Calc who={b.who} expr={<>{two(b.reliability)} × {two(b.conf)} × 1 × {b.fade.toFixed(3)} = {b.weight.toFixed(3)}</>} />}
          <div className="figures mt-2 bg-black/30 px-3 py-2 text-[11px] leading-relaxed text-clay/90">
            1 − (1 − {a.weight.toFixed(3)}) × (1 − {(b?.weight ?? 0).toFixed(3)})
            <br />= {f.atSecond.confidence.toFixed(3)}
          </div>
          <Row k="State" v={<span className="text-[#f0775c]">{f.atSecond.state}</span>} note={<><Fig>{f.atSecond.sources.length}</Fig> independent sources, at least <Fig>{f.thresholds.confirm}</Fig></>} />
          <ThresholdBar f={f} value={f.atSecond.confidence} sources={f.atSecond.sources.length} />
        </>
      );
    case "area": {
      const by = (v: string) => f.area.filter((c) => c.verdict === v).length;
      const e = f.egoSecond;
      return (
        <>
          <Title sub="Stage 5 and 6">Relevance and push</Title>
          <Row k="Pushed to" v={<><Fig>{f.area.length}</Fig> connected cars</>} note={<>Every one within <Fig>{f.areaRadius}</Fig> m</>} />
          <Row k="Already past it" v={<Fig>{by("past")}</Fig>} note="Their own software stays quiet" />
          <Row k="Warned" v={<Fig>{by("warn")}</Fig>} />
          <div className="mt-2 text-[12px] font-medium text-white">Your car decides</div>
          <Row k="Distance to it" v={<><Fig>{Math.round(e.ahead)}</Fig> m</>} />
          <Row k="Speed" v={<><Fig>{kmh(e.speed)}</Fig> km/h</>} />
          <Row k="Time to reach it" v={<><Fig>{e.ttr.toFixed(1)}</Fig> s</>} />
          <Row k="Stopping distance" v={<><Fig>{e.stop.toFixed(1)}</Fig> m</>} note={f.night ? "Reaction plus braking, with a 25% night margin" : "Reaction plus braking"} />
          <Row k="Looks ahead" v={<><Fig>{Math.round(e.horizon)}</Fig> m</>} note={<>Or <Fig>45</Fig> s of driving, whichever is further</>} />
          <Row k="Verdict" v={<span className="text-[#f0775c]">{e.tier ?? "not shown"}</span>} />
        </>
      );
    }
    case "alert":
      return (
        <>
          <Title>In your car</Title>
          <Row k="Shown" v={hazardName(f)} />
          <Row k="Tier" v={<span className="text-[#f0775c]">{f.egoSecond.tier}</span>} note="Critical: shown large, with an urgent chime and a spoken line" />
          <Row k="Distance" v={<><Fig>{Math.round(f.egoSecond.ahead)}</Fig> m</>} />
          <Row k="Your driver can see it" v="no, the bus is in the way" />
        </>
      );
    case "result":
      return (
        <>
          <Title>The result</Title>
          <Row k="First warning" v={<>second <Fig>{f.first.at.toFixed(1)}</Fig></>} note={<>A possible hazard, <Fig>{Math.round(f.egoFirst.ahead)}</Fig> m ahead, <Fig>{f.egoFirst.tier}</Fig></>} />
          <Row k="Confirmed" v={<>second <Fig>{f.second.at.toFixed(1)}</Fig></>} />
          <Row k="Your own camera" v={<>second <Fig>{f.own.at.toFixed(1)}</Fig></>} />
          <Row k="Head start" v={<span className="text-white"><Fig>{secs(f.lead)}</Fig> s</span>} />
          <Row k="By then" v={<><Fig>{kmh(f.egoOwn.speed)}</Fig> km/h, <Fig>{Math.round(f.egoOwn.ahead)}</Fig> m away</>} note={<>Stopping distance at that speed: <Fig>{f.egoOwn.stop.toFixed(1)}</Fig> m</>} />
        </>
      );
    case "trust":
      return (
        <>
          <Title>One car is not enough</Title>
          <Row k="One source" v="possible" note={<>Confirmed alone only at <Fig>{f.thresholds.strong}</Fig> or more</>} />
          <Row k="Two independent sources" v="confirmed" note={<>At <Fig>{f.thresholds.confirm}</Fig> or more</>} />
          <Row k="Same car twice" v="counts once" note="Each source's strongest report is used" />
          <Row k="Wrong reports" v="lower that device's weight" />
        </>
      );
    case "sources": {
      const names: [keyof StoryFacts["reliability"], string][] = [
        ["operator", "Traffic operator"],
        ["cctv", "City camera"],
        ["vision", "Car camera"],
        ["history", "Crash history"],
        ["driver-monitor", "Driver monitor"],
        ["citizen", "Citizen photo"],
        ["imu", "Phone or car jolt"],
        ["swerve", "Swerve"],
      ];
      return (
        <>
          <Title sub="How much one report of each kind counts">Sources the engine fuses</Title>
          {names.map(([k, label]) => (
            <Row key={k} k={label} v={<Fig>{two(f.reliability[k])}</Fig>} />
          ))}
          <Note>Cars that pass the spot and see nothing send a clear report, which lowers the hazard until it is resolved.</Note>
        </>
      );
    }
    case "summary":
    default:
      return (
        <>
          <Title>From sensor to warning</Title>
          <Row k="Seen by" v="the car ahead's camera" note={<>Person <Fig>{f.first.conf.toFixed(2)}</Fig>, about <Fig>28</Fig> ms a frame, on the car</>} />
          <Row k="Sent" v={<>about <Fig>350</Fig> B over MQTT</>} />
          <Row k="Fused" v={<><Fig>{two(f.atSecond.confidence)}</Fig>, {f.atSecond.state}</>} note={<>With an oncoming car, <Fig>{secs(f.second.at - f.first.at)}</Fig> s later</>} />
          <Row k="Pushed to" v={<><Fig>{f.area.length}</Fig> cars, <Fig>{f.area.filter((c) => c.verdict === "warn").length}</Fig> warned</>} />
          <Row k="Your head start" v={<span className="text-white"><Fig>{secs(f.lead)}</Fig> s</span>} />
        </>
      );
  }
}
