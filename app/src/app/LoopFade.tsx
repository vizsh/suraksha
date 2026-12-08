// The scenario is a 48 s loop. When it restarts, everything on the road would jump back to its
// starting place; a short fade through black with a caption makes that read as a replay.
import { useEffect, useState } from 'react'
import { LOOP, simTime } from '../world/clock'
import { useSim } from '../world/store'

const OUT = 0.7 // seconds of fade before the loop ends
const IN = 0.8 // and after it starts again

function fadeAt(t: number) {
  if (t > LOOP - OUT) return (t - (LOOP - OUT)) / OUT
  if (t < IN) return 1 - t / IN
  return 0
}

export function LoopFade() {
  const name = useSim((s) => s.world?.scenario.short)
  const [k, setK] = useState(0)
  useEffect(() => {
    let raf = 0
    let last = -1
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const v = Math.round(fadeAt(simTime()) * 40) / 40
      if (v !== last) {
        last = v
        setK(v)
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  if (k <= 0) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-[#05080a]" style={{ opacity: Math.min(1, k * 1.15) }} aria-hidden>
      <div className="text-center" style={{ opacity: Math.max(0, k * 1.6 - 0.6) }}>
        <div className="text-[15px] text-clay/55">Replaying the scenario</div>
        {name && <div className="mt-2 text-[20px] text-clay/85">{name}</div>}
      </div>
    </div>
  )
}
