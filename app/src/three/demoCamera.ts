// Where things stand in the "How it works" walkthrough, and where the camera looks for each shot.
// Everything is placed from the story's own facts: the hazard where the car ahead reported it, a
// cell tower on the kerb side just past it, the SuRaksha cloud stack floating to the right of the road.
import { sampleAgents, type World } from '../world/scenario'
import type { StoryFacts } from '../world/howItWorks'
import type { Shot } from '../world/demoScript'
import { CAR_SPECS } from './realism/vehicles'

export type Pose = [number, number, number, number, number, number]
type P3 = [number, number, number]

export interface Places {
  /** the hazard where it was first reported */
  hz: { x: number; z: number; s: number; heading: number }
  fwd: [number, number]
  right: [number, number]
  tower: { x: number; z: number; h: number }
  cloud: { x: number; z: number; heading: number; ys: number[]; w: number; d: number }
  oncoming: { x: number; z: number; heading: number }
}

export const SLAB_GAP = 9
const placeCache = new WeakMap<World, Places>()
export function placesFor(world: World, f: StoryFacts): Places {
  const hit = placeCache.get(world)
  if (hit) return hit
  const s = world.sStart + f.s
  const c = world.path.at(s, 0)
  const fwd: [number, number] = [Math.sin(c.heading), Math.cos(c.heading)]
  const right: [number, number] = [-Math.cos(c.heading), Math.sin(c.heading)]
  const tw = world.path.at(s + 42, -(world.halfWidth + 7.5))
  const on = world.path.at(s + 40, world.halfWidth + 4)
  const cx = f.first.pos[0] + right[0] * 150 + fwd[0] * 30
  const cz = f.first.pos[1] + right[1] * 150 + fwd[1] * 30
  const p: Places = {
    hz: { x: f.first.pos[0], z: f.first.pos[1], s, heading: c.heading },
    fwd,
    right,
    tower: { x: tw.x, z: tw.z, h: 32 },
    cloud: { x: cx, z: cz, heading: c.heading, ys: [0, 1, 2, 3, 4, 5].map((i) => 205 + i * SLAB_GAP), w: 40, d: 26 },
    oncoming: { x: on.x, z: on.z, heading: c.heading + Math.PI },
  }
  placeCache.set(world, p)
  return p
}

export interface Pin {
  x: number
  z: number
  heading: number
  height?: number
}

/** The story's actors at second t (copied: sampleAgents reuses its array). */
export function actors(world: World, t: number) {
  const all = sampleAgents(world, t)
  const pin = (id: string): Pin | null => {
    const a = all.find((x) => x.id === id)
    return a ? { x: a.x, z: a.z, heading: a.heading, height: a.height } : null
  }
  return { ego: pin('ego'), scout: pin('scout'), bus: pin('bus'), ped: pin('ped') }
}

/** A point in a vehicle's own frame (x to its left, y up, z forward) in world coordinates. */
export function local(a: Pin, lx: number, ly: number, lz: number): P3 {
  const c = Math.cos(a.heading)
  const s = Math.sin(a.heading)
  return [a.x + lx * c + lz * s, ly, a.z - lx * s + lz * c]
}

const S = CAR_SPECS.suv
const kz = 0.064
const zf = S.L / 2 - kz
const zr = -S.L / 2 + kz
const wb = zf - S.wsBase

/** Sensors on the car ahead (an SUV), in its own frame. */
export const SENSORS = {
  frontCam: [0, S.roof - 0.12, zf - S.wsTop + 0.12] as P3,
  grilleCam: [0, S.nose - 0.06, zf + 0.02] as P3,
  leftCam: [S.W / 2 + 0.06, S.belt + 0.03, wb - 0.12] as P3,
  rightCam: [-(S.W / 2 + 0.06), S.belt + 0.03, wb - 0.12] as P3,
  rearCam: [0, S.beltRear - 0.05, zr - 0.02] as P3,
  radar: [0, S.sill + 0.14, zf + 0.01] as P3,
  imu: [0, S.sill + 0.24, 0.15] as P3,
  wheelFL: [S.W / 2 - 0.27, S.wheelR, S.L * S.wheelZ] as P3,
  wheelFR: [-(S.W / 2 - 0.27), S.wheelR, S.L * S.wheelZ] as P3,
  wheelRL: [S.W / 2 - 0.27, S.wheelR, -S.L * S.wheelZ] as P3,
  wheelRR: [-(S.W / 2 - 0.27), S.wheelR, -S.L * S.wheelZ] as P3,
  steering: [-0.37, S.belt - 0.22, wb - 0.42] as P3,
  gnss: [0, S.roof + 0.07, zr + S.roofEnd + 0.38] as P3,
  tcu: [0.28, S.belt - 0.16, wb - 0.28] as P3,
  head: [0, S.belt + 0.02, wb - 0.34] as P3,
  gateway: [0, S.sill + 0.16, 0.55] as P3,
}
const H = CAR_SPECS.hatch
/** Your car's front camera, in its own frame. */
export const EGO_CAM: P3 = [0, H.roof - 0.12, H.L / 2 - kz - H.wsTop + 0.12]

const clamp01 = (k: number) => Math.min(1, Math.max(0, k))
export const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const mix3 = (a: P3, b: P3, k: number): P3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]

function orbit(cx: number, cz: number, ang: number, r: number, h: number, ty = 0): Pose {
  return [cx + Math.sin(ang) * r, h, cz + Math.cos(ang) * r, cx, ty, cz]
}
const look = (from: P3, to: P3): Pose => [...from, ...to]

/** The camera for a shot: [position, target]. `el` is seconds into the beat. */
export function shotPose(shot: Shot, world: World, f: StoryFacts, t: number, el: number): Pose {
  const P = placesFor(world, f)
  const A = actors(world, t)
  const { hz, fwd, right } = P
  const back = hz.heading + Math.PI
  const scout = A.scout ?? { x: hz.x, z: hz.z, heading: hz.heading }
  const ego = A.ego ?? { x: hz.x - fwd[0] * 60, z: hz.z - fwd[1] * 60, heading: hz.heading }
  const ped: P3 = A.ped ? [A.ped.x, 0.9, A.ped.z] : [hz.x, 0.9, hz.z]
  const cloudMid = (P.cloud.ys[0] + P.cloud.ys[5]) / 2
  const cloudCam = (): Pose => {
    const a = 0.35 + el * 0.008
    const ox = -right[0] * Math.cos(a) - fwd[0] * Math.sin(a)
    const oz = -right[1] * Math.cos(a) - fwd[1] * Math.sin(a)
    // aim a little ahead of the stack so its labels, which hang off its near end, stay in frame
    const ax = P.cloud.x + fwd[0] * 16
    const az = P.cloud.z + fwd[1] * 16
    return [ax + ox * 205, cloudMid + 42, az + oz * 205, ax, cloudMid - 4, az]
  }
  switch (shot) {
    case 'city':
      return orbit(hz.x, hz.z, back + 0.75 + el * 0.012, 640, 390, 0)
    case 'bus': {
      const d = el * 0.25
      return [hz.x - fwd[0] * (56 - d) + right[0] * 15, 23, hz.z - fwd[1] * (56 - d) + right[1] * 15, hz.x + fwd[0] * 3, 1, hz.z + fwd[1] * 3]
    }
    case 'carReveal': {
      const k = ease(clamp01(el / 4))
      return orbit(scout.x, scout.z, scout.heading - 0.95 + el * 0.05, mix(19, 12.5, k), mix(9.5, 6.4, k), 0.9)
    }
    case 'carFront':
      return look(local(scout, 3.0, 2.9, 9.4), local(scout, 0, 1.2, 0.5))
    case 'carRadar':
      return look(local(scout, -2.5, 1.3, 9.2), local(scout, 0, 0.62, 1.7))
    case 'carMotion':
      return look(local(scout, -10.5, 3.9, 1.6), local(scout, 0, 0.6, 0.05))
    case 'carRoof':
      return look(local(scout, 3.8, 6.6, -7.8), local(scout, 0, 1.4, -0.5))
    case 'carNet':
      return look(local(scout, 5.0, 9.8, 4.4), local(scout, 0, 0.7, 0))
    case 'detect': {
      const mid: P3 = [(scout.x + ped[0]) / 2, 0.8, (scout.z + ped[2]) / 2]
      return orbit(mid[0], mid[2], back + 1.05, 25, 14, 0.8)
    }
    case 'report':
      return look(local(scout, 4.6, 6.2, -9.6), local(scout, 0, 1.4, 0.4))
    case 'tower': {
      // high behind the car ahead: the car low in the frame, the tower it talks to above
      const sf: [number, number] = [Math.sin(scout.heading), Math.cos(scout.heading)]
      const mx = (scout.x + P.tower.x) / 2
      const mz = (scout.z + P.tower.z) / 2
      return [scout.x - sf[0] * 80 + right[0] * 20, 45, scout.z - sf[1] * 80 + right[1] * 20, mx, 10, mz]
    }
    case 'rise':
    case 'cloud':
      return cloudCam()
    case 'second': {
      // behind the oncoming car, looking down the road at the person it sees
      const o = P.oncoming
      return [o.x + fwd[0] * 30 + right[0] * 10, 20, o.z + fwd[1] * 30 + right[1] * 10, o.x - fwd[0] * 10 - right[0] * 6, 0, o.z - fwd[1] * 10 - right[1] * 6]
    }
    case 'area':
      return [hz.x - fwd[0] * 640 - right[0] * 120, 880, hz.z - fwd[1] * 640 - right[1] * 120, hz.x + fwd[0] * 40, 0, hz.z + fwd[1] * 40]
    case 'areaEgo': {
      const ef: [number, number] = [Math.sin(ego.heading), Math.cos(ego.heading)]
      return [ego.x - ef[0] * 62 + right[0] * 22, 36, ego.z - ef[1] * 62 + right[1] * 22, mix(ego.x, hz.x, 0.6), 0, mix(ego.z, hz.z, 0.6)]
    }
    case 'egoAlert':
      return look(local(ego, 3.2, 4.4, -13), local(ego, 0, 1.2, 26))
    case 'chase':
      return look(local(ego, 2.8, 4.6, -14), local(ego, 0, 1.1, 26))
    case 'egoSees':
      return look(local(ego, 4.6, 6.4, -12.5), mix3([ego.x, 1, ego.z], ped, 0.62))
    case 'pullout': {
      const k = ease(clamp01(el / 9))
      const a = local(ego, 6, 8, -20)
      const b: P3 = [hz.x - fwd[0] * 280 - right[0] * 170, 230, hz.z - fwd[1] * 280 - right[1] * 170]
      const ta: P3 = [ego.x, 1, ego.z]
      const tb: P3 = [hz.x, 0, hz.z]
      return look(mix3(a, b, k), mix3(ta, tb, k))
    }
    case 'end':
    default:
      return orbit(hz.x, hz.z, back + 0.5 + el * 0.015, 430, 270, 0)
  }
}

/** Seconds a cut to this shot takes to fly. */
export function blendTime(shot: Shot, dist: number) {
  if (shot === 'rise') return 4.6
  return Math.min(3.2, Math.max(1.4, dist / 110))
}

/** Blend between two poses, lifting long moves over the city. */
export function blendPose(a: Pose, b: Pose, k: number, lift: boolean): Pose {
  const e = ease(clamp01(k))
  const out = a.map((v, i) => mix(v, b[i], e)) as Pose
  if (lift) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    if (d > 150) out[1] += Math.sin(Math.PI * e) * Math.min(160, d * 0.18)
  }
  return out
}
