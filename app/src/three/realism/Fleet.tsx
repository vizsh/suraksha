// Every vehicle in the scenario, drawn with the procedural models: one instanced mesh per part
// per model, all sharing the same per-vehicle matrices. Connected cars carry a survey-blue
// ground ring; the ego car a stronger one. The in-dash lane view passes its own finish, a
// distance filter and soft contact shadows.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sampleAgents, type Agent, type World } from '../../world/scenario'
import { simTime } from '../../world/clock'
import { BLINK_OFF, PAINTS, TAIL_CRUISE, makeMaterials, vehicleModels, type PartKind, type VariantKey } from './vehicles'

const MAX: Record<VariantKey, number> = { hatch: 40, sedan: 30, suv: 24, bus: 4, auto: 20, bike: 20, cow: 6, cowLying: 6 }
const BEST_RED = '#c8261f'
const BLOBS = 96

function hashStr(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

export function variantOf(a: Agent): VariantKey | null {
  if (a.kind === 'bus') return 'bus'
  if (a.kind === 'auto') return 'auto'
  if (a.kind === 'bike') return 'bike'
  if (a.kind === 'cow') return a.lying ? 'cowLying' : 'cow'
  if (a.kind !== 'car') return null
  if (a.role === 'ego') return 'hatch'
  const h = hashStr(a.id)
  return h < 0.45 ? 'hatch' : h < 0.75 ? 'sedan' : 'suv'
}

/** Ground footprint of each model, metres: width and length, for the contact shadow. */
const FOOT: Record<VariantKey, [number, number]> = { hatch: [1.85, 4.0], sedan: [1.9, 4.6], suv: [1.95, 4.6], bus: [2.7, 11.9], auto: [1.45, 2.8], bike: [0.8, 2.1], cow: [0.9, 2.2], cowLying: [1.1, 2.0] }

let blobTex: THREE.CanvasTexture | null = null
/** A soft rounded-rectangle shadow, darkest under the body. */
function blobTexture() {
  if (blobTex) return blobTex
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 128
  const g = c.getContext('2d')!
  g.filter = 'blur(9px)'
  g.fillStyle = 'rgba(0,0,0,0.9)'
  g.beginPath()
  g.roundRect(14, 16, 36, 96, 12)
  g.fill()
  blobTex = new THREE.CanvasTexture(c)
  return blobTex
}

export function Fleet({
  world,
  night = false,
  rings = true,
  hide,
  materials,
  paintOf,
  keep,
  blobs = false,
}: {
  world: World
  night?: boolean
  rings?: boolean
  hide?: string
  /** a different finish for every part, as from makeMaterials */
  materials?: Record<PartKind, THREE.Material>
  /** body colour per vehicle, given the colour it would have had */
  paintOf?: (a: Agent, v: VariantKey, base: string) => string
  /** draw only these */
  keep?: (a: Agent) => boolean
  /** soft contact shadows under every vehicle */
  blobs?: boolean
}) {
  const models = useMemo(() => vehicleModels(), [])
  const own = useMemo(() => makeMaterials(night), [night])
  const mats = materials ?? own
  const blobRef = useRef<THREE.InstancedMesh>(null)
  const blobGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1)
    g.rotateX(-Math.PI / 2)
    return g
  }, [])
  const refs = useRef<Partial<Record<`${VariantKey}:${PartKind}`, THREE.InstancedMesh>>>({})
  const ringRef = useRef<THREE.InstancedMesh>(null)
  const tmp = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])
  const ringGeo = useMemo(() => {
    const g = new THREE.RingGeometry(2.6, 3.1, 40)
    g.rotateX(-Math.PI / 2)
    return g
  }, [])

  useFrame(() => {
    const agents = sampleAgents(world, simTime())
    const counts: Partial<Record<VariantKey, number>> = {}
    let rc = 0
    let bc = 0
    for (const a of agents) {
      const v = variantOf(a)
      if (!v || a.id === hide || (keep && !keep(a))) continue
      const i = counts[v] ?? 0
      if (i >= MAX[v]) continue
      counts[v] = i + 1
      if (blobs && blobRef.current && bc < BLOBS) {
        const [w, l] = FOOT[v]
        tmp.position.set(a.x, 0.07, a.z)
        tmp.rotation.set(0, a.heading, 0)
        tmp.scale.set(w * 1.5, 1, l * 1.22)
        tmp.updateMatrix()
        blobRef.current.setMatrixAt(bc++, tmp.matrix)
      }
      tmp.position.set(a.x, 0.02, a.z)
      tmp.rotation.set(0, a.heading, 0)
      tmp.scale.set(1, 1, 1)
      tmp.updateMatrix()
      const base = a.paint ?? (v === 'bus' ? BEST_RED : a.role === 'ego' ? '#d9dde0' : PAINTS[Math.floor(hashStr(a.id + 'p') * PAINTS.length)])
      const paint = paintOf ? paintOf(a, v, base) : base
      for (const part of Object.keys(models[v]) as PartKind[]) {
        const m = refs.current[`${v}:${part}`]
        if (!m) continue
        m.setMatrixAt(i, tmp.matrix)
        if (part === 'paint' || part === 'hide') m.setColorAt(i, col.set(paint))
        else if (part === 'tail') m.setColorAt(i, col.setScalar(a.brake ? 1 : TAIL_CRUISE))
        // indicators: -1 left, 1 right, 2 both (hazard lights); set only while the lamp is lit
        else if (part === 'blinkL') m.setColorAt(i, col.setScalar(a.blink === -1 || a.blink === 2 ? 1 : BLINK_OFF))
        else if (part === 'blinkR') m.setColorAt(i, col.setScalar(a.blink === 1 || a.blink === 2 ? 1 : BLINK_OFF))
      }
      if (rings && a.connected && ringRef.current && rc < 64) {
        tmp.position.y = 0.12
        tmp.scale.setScalar(a.role === 'ego' ? 1.25 : 1)
        tmp.updateMatrix()
        ringRef.current.setMatrixAt(rc, tmp.matrix)
        ringRef.current.setColorAt(rc, col.set(a.role === 'ego' ? '#1f6fb2' : '#5d9bd0'))
        rc++
      }
    }
    for (const v of Object.keys(models) as VariantKey[]) {
      for (const part of Object.keys(models[v]) as PartKind[]) {
        const m = refs.current[`${v}:${part}`]
        if (!m) continue
        m.count = counts[v] ?? 0
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
      }
    }
    if (blobRef.current) {
      blobRef.current.count = bc
      blobRef.current.instanceMatrix.needsUpdate = true
    }
    if (ringRef.current) {
      ringRef.current.count = rc
      ringRef.current.instanceMatrix.needsUpdate = true
      if (ringRef.current.instanceColor) ringRef.current.instanceColor.needsUpdate = true
    }
  })

  return (
    <group>
      {(Object.keys(models) as VariantKey[]).flatMap((v) =>
        (Object.entries(models[v]) as [PartKind, THREE.BufferGeometry][]).map(([part, geo]) => (
          <instancedMesh
            key={`${v}:${part}`}
            ref={(r) => {
              if (!r) return
              refs.current[`${v}:${part}`] = r
              // per-instance colour from the start, so the shader is compiled with it before the first frame
              if ((part === 'paint' || part === 'tail' || part === 'hide' || part === 'blinkL' || part === 'blinkR') && !r.instanceColor) r.setColorAt(0, new THREE.Color(1, 1, 1))
            }}
            args={[geo, mats[part], MAX[v]]}
            castShadow={part === 'paint' || part === 'trim' || part === 'accent'}
            receiveShadow={part === 'paint'}
            frustumCulled={false}
          />
        )),
      )}
      {blobs && (
        <instancedMesh ref={blobRef} args={[blobGeo, undefined, BLOBS]} frustumCulled={false} renderOrder={2}>
          <meshBasicMaterial map={blobTexture()} transparent opacity={0.75} depthWrite={false} toneMapped={false} color="#000000" />
        </instancedMesh>
      )}
      {rings && (
        <instancedMesh ref={ringRef} args={[ringGeo, undefined, 64]} frustumCulled={false} renderOrder={5}>
          <meshBasicMaterial transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </instancedMesh>
      )}
    </group>
  )
}
