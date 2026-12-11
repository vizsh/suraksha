// The in-dash lane view, in 3D: your car from behind and above, every vehicle, person and animal
// in its real place, and one road surface that draws the lane lines, your advised lane, where you
// could stop and the network's hazards. Each hazard is pinned with its distance; tap it for the
// evidence. Everything is read from the same simulation as the other views.
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Environment, PerspectiveCamera } from '@react-three/drei'
import { Bloom, SMAA } from '@react-three/postprocessing'
import * as THREE from 'three'
import { Composer, Frame } from '../three/Canvases'
import { Fleet } from '../three/realism/Fleet'
import { makeMaterials, type PartKind, type VariantKey } from '../three/realism/vehicles'
import { Walkers } from '../three/realism/Walkers'
import { BarricadeSet } from '../three/realism/Street'
import { Hazards } from '../three/realism/Hazards'
import { egoSAt, egoSpeed, sampleAgents, type Agent, type World } from '../world/scenario'
import type { Path } from '../world/corridor'
import { simTime } from '../world/clock'
import { useSim, type FeedView } from '../world/store'
import { useAtmos } from '../world/atmos'
import { stoppingDistance } from '../engine/relevance'
import { useDashPrefs } from './dashPrefs'
import { STATE, StateGlyph } from './bits'

const BG = '#0a0f14'
const BACK = 18 // metres the camera sits behind your car
const UP = 7.5 // and above the road
const AHEAD = 18 // it looks at the road this far ahead of your car
const FOV = 38
const FAR = 170 // metres of road drawn ahead
const KEEP = FAR + 40 // vehicles drawn within this distance
const ZONES = 8
const ALL_LANES = new Set(['pedestrian', 'waterlogging', 'animal'])
const ADVICE_COLOR = {
  left: '#4aa3ff',
  right: '#4aa3ff',
  stay: '#4aa3ff',
  slow: '#d19a1c',
  stop: '#e0401f',
} as const

/** Hazards shown on the road: on the route ahead, not predictions or risk areas. */
function shownOnRoad(f: FeedView) {
  return f.ahead < FAR && f.ahead > -5 && f.threat.state !== 'predicted' && f.threat.kind !== 'risk-zone'
}

/** A point beside the route with a smoothed direction, so nothing jumps at the corners of the map's polyline. */
function frameAt(path: Path, s: number, off: number) {
  const c = path.at(s)
  const a = path.at(Math.max(0, s - 5))
  const b = path.at(Math.min(path.length, s + 5))
  let tx = b.x - a.x
  let tz = b.z - a.z
  const l = Math.hypot(tx, tz) || 1
  tx /= l
  tz /= l
  // right-hand normal, as Path.at
  return { x: c.x - tz * off, z: c.z + tx * off, tx, tz }
}

function paintEdges(world: World): {
  edges: [number, number]
  dividers: number[]
} {
  const p = world.scenario.paint ?? {
    dashes: [-1.75, 1.75],
    edges: [-5.4, 5.4],
  }
  return {
    edges: [Math.min(...p.edges), Math.max(...p.edges)],
    dividers: p.dashes.slice(0, 4),
  }
}

/** Where you could stop at this speed, where a warning turns critical, and whether a hazard is inside. The engine uses the same formula. */
function envelopeAt(world: World, t: number, feed: FeedView[]) {
  const egoLane = world.egoLane(t)
  const wet = useAtmos.getState().rain || !!world.scenario.rain
  const stop = stoppingDistance(egoSpeed(world, t), wet) * (world.scenario.time === 'night' ? 1.25 : 1)
  const crit = stop * 1.8
  const shown = useDashPrefs.getState().envelope && stop >= 3
  const inside = feed.some((f) => f.ahead > 0 && f.ahead < crit && (ALL_LANES.has(f.threat.kind) || Math.abs(f.threat.offset - egoLane) < 2))
  return { egoLane, wet, stop, crit, shown, inside }
}

/** Screen positions of the labels over the canvas, written by the scene each frame, read by the DOM layer. */
interface Tags {
  pins: Map<string, { x: number; y: number; on: boolean }>
  stop: { x: number; y: number; on: boolean; text: string; hot: boolean }
}

// ---------------------------------------------------------------------------------------------
// The road surface
// ---------------------------------------------------------------------------------------------

function roadGeometry(world: World, edges: [number, number]) {
  const s0 = world.egoS[0] - 60
  const s1 = world.egoS[world.egoS.length - 1] + FAR + 20
  const cols = [edges[0] - 7, edges[0] - 0.6, edges[1] + 0.6, edges[1] + 7]
  const n = Math.ceil(s1 - s0)
  const pos = new Float32Array((n + 1) * cols.length * 3)
  const road = new Float32Array((n + 1) * cols.length * 2)
  const idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n
    cols.forEach((o, j) => {
      const f = frameAt(world.path, s, o)
      const k = i * cols.length + j
      pos.set([f.x, 0.05, f.z], k * 3)
      road.set([o, s], k * 2)
    })
  }
  const C = cols.length
  for (let i = 0; i < n; i++)
    for (let j = 0; j < C - 1; j++) {
      const a = i * C + j
      idx.push(a, a + C, a + 1, a + 1, a + C, a + C + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aRoad', new THREE.BufferAttribute(road, 2))
  g.setIndex(idx)
  return g
}

const VERT = /* glsl */ `
attribute vec2 aRoad;
varying vec2 vRoad;
void main() {
  vRoad = aRoad;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAG = /* glsl */ `
uniform float uEgoS;
uniform float uTime;
uniform vec2 uEdges;
uniform float uDiv[4];
uniform int uDivN;
uniform vec3 uNear;
uniform vec3 uFar;
uniform vec3 uBg;
uniform vec3 uLine;
uniform vec3 uLane;       // advised lane: centre offset, strength, chevrons flowing (1) or a still band (0)
uniform vec3 uLaneCol;
uniform vec4 uEnv;        // your lane, stopping distance, critical distance, shown
uniform vec3 uEnvCol;
uniform vec4 uZone[${ZONES}];    // s, offset, half length, half width
uniform vec4 uZoneCol[${ZONES}]; // colour, confirmed
uniform int uZoneN;
varying vec2 vRoad;

float band(float x, float w) {
  float a = fwidth(x);
  return 1.0 - smoothstep(w - a, w + a, abs(x));
}

void main() {
  float off = vRoad.x;
  float s = vRoad.y;
  float d = s - uEgoS;
  vec3 col = mix(uNear, uFar, smoothstep(0.0, 130.0, d));
  // beyond the edge lines the surface darkens into the shoulder, then fades out
  float outside = max(uEdges.x - off, off - uEdges.y);
  float onRoad = 1.0 - smoothstep(0.0, 0.5, outside);
  float present = max(onRoad, (1.0 - smoothstep(0.0, 6.5, outside)) * 0.42);

  // the advised lane: a soft band with chevrons flowing ahead
  if (uLane.y > 0.002) {
    float x = off - uLane.x;
    float inLane = 1.0 - smoothstep(1.2, 1.65, abs(x));
    float span = smoothstep(4.0, 10.0, d) * (1.0 - smoothstep(70.0, 110.0, d));
    float v = fract((d - 1.1 * abs(x) - uTime * 7.0) / 6.5);
    float chev = smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.22, 0.3, v));
    col = mix(col, uLaneCol, inLane * span * uLane.y * (0.16 + mix(0.1, 0.32 * chev, uLane.z)));
  }

  // where you could stop, on your lane, and fainter to where a warning turns critical
  if (uEnv.w > 0.5) {
    float inLane = 1.0 - smoothstep(1.3, 1.55, abs(off - uEnv.x));
    float start = smoothstep(2.0, 3.0, d);
    float toStop = start * (1.0 - smoothstep(uEnv.y - 0.2, uEnv.y + 0.2, d));
    float toCrit = start * (1.0 - smoothstep(uEnv.z - 0.4, uEnv.z + 0.4, d));
    col = mix(col, uEnvCol, inLane * (toCrit * 0.07 + toStop * 0.15));
    float stopLine = band(d - uEnv.y, 0.16) * (1.0 - smoothstep(1.55, 1.7, abs(off - uEnv.x)));
    col = mix(col, uEnvCol, stopLine * 0.95);
  }

  // hazards from the network: a zone on their lane, dashed until confirmed
  for (int i = 0; i < ${ZONES}; i++) {
    if (i >= uZoneN) break;
    vec4 z = uZone[i];
    vec4 zc = uZoneCol[i];
    vec2 q = vec2(abs(s - z.x) - z.z, abs(off - z.y) - z.w);
    float sd = max(q.x, q.y);
    float aa = fwidth(sd);
    float inside = 1.0 - smoothstep(-aa, aa, sd);
    float edge = band(sd + 0.12, 0.09);
    float dash = zc.w > 0.5 ? 1.0 : step(0.5, fract((s + off) * 0.42));
    col = mix(col, zc.rgb, inside * (zc.w > 0.5 ? 0.3 : 0.16));
    col = mix(col, zc.rgb, edge * dash);
    present = max(present, inside);
  }

  // lane lines: solid edges, dashed dividers fixed to the road so they stream past
  float lines = max(band(off - uEdges.x, 0.075), band(off - uEdges.y, 0.075));
  float p = fract(s / 9.0);
  float fw = max(fwidth(s / 9.0), 1e-4);
  float dashOn = clamp(p / fw, 0.0, 1.0) * clamp((0.5 - p) / fw, 0.0, 1.0);
  for (int i = 0; i < 4; i++) {
    if (i >= uDivN) break;
    lines = max(lines, band(off - uDiv[i], 0.065) * dashOn);
  }
  col = mix(col, uLine, lines * 0.85);

  float fade = smoothstep(-34.0, -18.0, d) * (1.0 - smoothstep(${FAR - 60}.0, ${FAR}.0, d));
  gl_FragColor = vec4(mix(uBg, col, present * fade), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function Road({ world }: { world: World }) {
  const { edges, dividers } = useMemo(() => paintEdges(world), [world])
  const geo = useMemo(() => roadGeometry(world, edges), [world, edges])
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
        side: THREE.DoubleSide,
        uniforms: {
          uEgoS: { value: 0 },
          uTime: { value: 0 },
          uEdges: { value: new THREE.Vector2(...edges) },
          uDiv: { value: [0, 1, 2, 3].map((i) => dividers[i] ?? 0) },
          uDivN: { value: dividers.length },
          uNear: { value: new THREE.Color('#222c36') },
          uFar: { value: new THREE.Color('#151c23') },
          uBg: { value: new THREE.Color(BG) },
          uLine: { value: new THREE.Color('#e3eaf1') },
          uLane: { value: new THREE.Vector3(0, 0, 1) },
          uLaneCol: { value: new THREE.Color('#4aa3ff') },
          uEnv: { value: new THREE.Vector4() },
          uEnvCol: { value: new THREE.Color('#4aa3ff') },
          uZone: {
            value: Array.from({ length: ZONES }, () => new THREE.Vector4()),
          },
          uZoneCol: {
            value: Array.from({ length: ZONES }, () => new THREE.Vector4()),
          },
          uZoneN: { value: 0 },
        },
      }),
    [edges, dividers],
  )
  const lane = useRef(0)
  const col = useMemo(() => new THREE.Color(), [])

  useFrame((_, dt) => {
    const t = simTime()
    const u = mat.uniforms
    const egoS = egoSAt(world, t) + world.sStart
    const egoLane = world.egoLane(t)
    u.uEgoS.value = egoS
    u.uTime.value = performance.now() / 1000

    // the advised lane: where the advice takes you, or the lane you are told to keep
    const advice = world.scenario.advice.find((a) => t > a.t0 && t < a.t1)
    const want = advice ? 1 : 0
    lane.current += (want - lane.current) * (1 - Math.exp(-dt * 5))
    if (advice) {
      const turn = advice.toward === 'left' || advice.toward === 'right'
      // a lane change or keep-lane flows ahead; stop and slow are a still band
      u.uLane.value.set(turn ? world.egoLane(Math.min(47.9, advice.t1)) : egoLane, lane.current, advice.toward === 'stop' || advice.toward === 'slow' ? 0 : 1)
      ;(u.uLaneCol.value as THREE.Color).set(ADVICE_COLOR[advice.toward])
    } else u.uLane.value.y = lane.current

    // hazards, and whether any is inside where you could stop
    const feed = useSim.getState().feed.filter(shownOnRoad)
    const { edges: e } = paintEdges(world)
    let n = 0
    for (const f of feed) {
      if (n >= ZONES) break
      const all = ALL_LANES.has(f.threat.kind)
      ;(u.uZone.value as THREE.Vector4[])[n].set(f.threat.s, all ? (e[0] + e[1]) / 2 : f.threat.offset, 5, all ? (e[1] - e[0]) / 2 : 1.7)
      col.set(STATE[f.threat.state].color)
      ;(u.uZoneCol.value as THREE.Vector4[])[n].set(col.r, col.g, col.b, f.threat.state === 'confirmed' ? 1 : 0)
      n++
    }
    u.uZoneN.value = n

    const env = envelopeAt(world, t, feed)
    u.uEnv.value.set(env.egoLane, Math.min(env.stop, FAR), Math.min(env.crit, FAR), env.shown ? 1 : 0)
    ;(u.uEnvCol.value as THREE.Color).set(env.inside ? '#e0401f' : '#4aa3ff')
  })

  return <mesh geometry={geo} material={mat} frustumCulled={false} />
}

/** Projects each hazard's pin head and the stopping distance's label to screen pixels, once per frame. */
function Projector({ world, tags }: { world: World; tags: Tags }) {
  const camera = useThree((st) => st.camera)
  const size = useThree((st) => st.size)
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const t = simTime()
    const feed = useSim.getState().feed.filter(shownOnRoad).slice(0, ZONES)
    const put = (x: number, y: number, z: number) => {
      v.set(x, y, z).project(camera)
      return {
        x: ((v.x + 1) / 2) * size.width,
        y: ((1 - v.y) / 2) * size.height,
        on: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1,
      }
    }
    tags.pins.clear()
    for (const f of feed) tags.pins.set(f.id, put(f.threat.pos[0], 3.4, f.threat.pos[1]))
    const env = envelopeAt(world, t, feed)
    if (env.shown) {
      const p = frameAt(world.path, egoSAt(world, t) + world.sStart + Math.min(env.stop, FAR), env.egoLane + 2.4)
      tags.stop = {
        ...put(p.x, 0.3, p.z),
        text: `stop ${Math.round(env.stop)} m${env.wet ? ', wet' : ''}`,
        hot: env.inside,
      }
    } else tags.stop.on = false
  })
  return null
}

/** The pins' heads and the stopping distance, as ordinary buttons and text over the canvas. */
function TagLayer({ tags, onOpen }: { tags: Tags; onOpen: (id: string) => void }) {
  const feed = useSim((s) => s.feed)
  const pins = feed.filter(shownOnRoad).slice(0, ZONES)
  const els = useRef(new Map<string, HTMLElement>())
  const stop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      for (const [id, el] of els.current) {
        const p = tags.pins.get(id)
        el.style.visibility = p?.on ? 'visible' : 'hidden'
        if (p?.on) el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%)`
      }
      const s = tags.stop
      const el = stop.current
      if (!el) return
      el.style.visibility = s.on ? 'visible' : 'hidden'
      if (s.on) {
        el.style.transform = `translate3d(${s.x}px, ${s.y}px, 0) translate(-50%, -50%)`
        if (el.textContent !== s.text) el.textContent = s.text
        el.style.color = s.hot ? '#ff8a70' : '#8cc6ff'
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [tags])
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      <div
        ref={stop}
        className="absolute left-0 top-0 whitespace-nowrap text-[15px] font-medium"
        style={{
          visibility: 'hidden',
          fontVariantNumeric: 'tabular-nums',
          textShadow: '0 1px 3px rgba(0,0,0,0.8)',
        }}
      />
      {pins.map((f) => {
        const c = STATE[f.threat.state].color
        return (
          <button
            key={f.id}
            ref={(el) => {
              if (el) els.current.set(f.id, el)
              else els.current.delete(f.id)
            }}
            onClick={() => onOpen(f.id)}
            aria-label={`${f.threat.label}, ${Math.round(Math.max(0, f.ahead))} metres: show the evidence`}
            className="pointer-events-auto absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0b1218]/90 py-1 pl-1.5 pr-3 text-[16px] text-[#e9edf1]"
            style={{
              visibility: 'hidden',
              boxShadow: `inset 0 0 0 1.5px ${c}, 0 6px 18px rgba(0,0,0,0.45)`,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <StateGlyph state={f.threat.state} size={18} night />
            {Math.round(Math.max(0, f.ahead))} m
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Vehicles: the same models as the city, in a satin finish with a cool edge light
// ---------------------------------------------------------------------------------------------

function dashMaterials(): Record<PartKind, THREE.Material> {
  const m = makeMaterials(true)
  const paint = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    metalness: 0.25,
    roughness: 0.36,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.3,
  })
  paint.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  {
    float facing = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
    totalEmissiveRadiance += vec3(0.16, 0.26, 0.4) * pow(1.0 - facing, 3.0);
  }`,
    )
  }
  paint.customProgramCacheKey = () => 'dash-paint'
  return {
    ...m,
    paint,
    glass: new THREE.MeshPhysicalMaterial({
      color: '#0a1117',
      metalness: 0.5,
      roughness: 0.05,
      clearcoat: 1,
      envMapIntensity: 1.6,
    }),
    trim: new THREE.MeshStandardMaterial({
      color: '#14181c',
      roughness: 0.5,
      metalness: 0.3,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: '#a89552',
      roughness: 0.45,
      metalness: 0.1,
    }),
    hide: new THREE.MeshStandardMaterial({ color: '#d8d2c8', roughness: 0.85 }),
  }
}

const shade = new Map<string, string>()
const hsl = { h: 0, s: 0, l: 0 }
/** Other vehicles in cool greys that keep their light or dark paint; buses keep a muted colour; yours is pearl white. */
function dashPaint(a: Agent, v: VariantKey, base: string) {
  if (a.role === 'ego') return '#f4f6f8'
  if (v === 'cow' || v === 'cowLying') return base
  const key = v + base
  let out = shade.get(key)
  if (!out) {
    const c = new THREE.Color(base)
    c.getHSL(hsl, THREE.SRGBColorSpace)
    if (v === 'bus') c.setHSL(hsl.h, hsl.s * 0.6, 0.3 + hsl.l * 0.3, THREE.SRGBColorSpace)
    else c.setHSL(0.58, 0.07, 0.3 + hsl.l * 0.42, THREE.SRGBColorSpace)
    out = '#' + c.getHexString()
    shade.set(key, out)
  }
  return out
}

let haloTex: THREE.CanvasTexture | null = null
function haloTexture() {
  if (haloTex) return haloTex
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,255,255,0.75)')
  grad.addColorStop(0.55, 'rgba(255,255,255,0.28)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  haloTex = new THREE.CanvasTexture(c)
  return haloTex
}

/** Per-instance colour from the start, so the shader is compiled with it before the first frame. */
function withColour(m: THREE.InstancedMesh | null) {
  if (m && !m.instanceColor) m.setColorAt(0, new THREE.Color(1, 1, 1))
  return m
}

function flatRing(inner: number, outer: number) {
  const g = new THREE.RingGeometry(inner, outer, 48)
  g.rotateX(-Math.PI / 2)
  return g
}

/** Under your car a soft light; a thin blue ring under each connected car; people and animals ringed in the colour of what they are. */
function Markers({ world, near }: { world: World; near: (a: Agent) => boolean }) {
  const thin = useRef<THREE.InstancedMesh | null>(null)
  const thick = useRef<THREE.InstancedMesh | null>(null)
  const ego = useRef<THREE.Group>(null)
  const geo = useMemo(
    () => ({
      thin: flatRing(0.955, 1),
      thick: flatRing(0.72, 1),
      egoRing: flatRing(2.86, 2.95),
      halo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    }),
    [],
  )
  const tmp = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const a1 = thin.current
    const a2 = thick.current
    if (!a1 || !a2) return
    let n1 = 0
    let n2 = 0
    for (const a of sampleAgents(world, simTime())) {
      if (a.role === 'ego') {
        ego.current?.position.set(a.x, 0.075, a.z)
        ego.current?.rotation.set(0, a.heading, 0)
        continue
      }
      const vru = a.kind === 'ped' || a.kind === 'cow'
      if ((!vru && !a.connected) || !near(a)) continue
      tmp.position.set(a.x, 0.09, a.z)
      tmp.rotation.set(0, 0, 0)
      if (vru && n2 < 32) {
        tmp.scale.setScalar(a.kind === 'cow' ? 1.7 : 0.85)
        tmp.updateMatrix()
        a2.setMatrixAt(n2, tmp.matrix)
        a2.setColorAt(n2++, col.set(a.kind === 'cow' ? '#d19a1c' : '#e0401f'))
      } else if (!vru && n1 < 32) {
        tmp.scale.setScalar(a.kind === 'bus' ? 6.8 : 2.7)
        tmp.updateMatrix()
        a1.setMatrixAt(n1, tmp.matrix)
        a1.setColorAt(n1++, col.set('#4aa3ff'))
      }
    }
    for (const [m, n] of [
      [a1, n1],
      [a2, n2],
    ] as const) {
      m.count = n
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  })
  return (
    <>
      <instancedMesh ref={(r) => void (thin.current = withColour(r))} args={[geo.thin, undefined, 32]} frustumCulled={false} renderOrder={4}>
        <meshBasicMaterial transparent opacity={0.6} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={(r) => void (thick.current = withColour(r))} args={[geo.thick, undefined, 32]} frustumCulled={false} renderOrder={4}>
        <meshBasicMaterial transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <group ref={ego}>
        <mesh geometry={geo.halo} scale={[4.6, 1, 7.2]} renderOrder={3}>
          <meshBasicMaterial map={haloTexture()} color="#4aa3ff" transparent opacity={0.45} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh geometry={geo.egoRing} renderOrder={4}>
          <meshBasicMaterial color="#4aa3ff" transparent opacity={0.7} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
    </>
  )
}

// ---------------------------------------------------------------------------------------------
// Hazard pins
// ---------------------------------------------------------------------------------------------

/** A thin stem from each hazard up to its label, and a ring where it stands. */
function Pins() {
  const feed = useSim((s) => s.feed)
  return (
    <>
      {feed
        .filter(shownOnRoad)
        .slice(0, ZONES)
        .map((f) => {
          const c = STATE[f.threat.state].color
          return (
            <group key={f.id} position={[f.threat.pos[0], 0, f.threat.pos[1]]}>
              <mesh position={[0, 1.6, 0]}>
                <cylinderGeometry args={[0.04, 0.04, 3.2, 6]} />
                <meshBasicMaterial color={c} transparent opacity={0.75} toneMapped={false} />
              </mesh>
              <mesh position={[0, 0.11, 0]} rotation-x={-Math.PI / 2} renderOrder={4}>
                <ringGeometry args={[0.3, 0.5, 32]} />
                <meshBasicMaterial color={c} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
              </mesh>
            </group>
          )
        })}
    </>
  )
}

// ---------------------------------------------------------------------------------------------
// Camera and light follow your car
// ---------------------------------------------------------------------------------------------

function Rig({ world }: { world: World }) {
  const camera = useThree((s) => s.camera)
  const key = useRef<THREE.DirectionalLight>(null)
  const rim = useRef<THREE.DirectionalLight>(null)
  const lane = useRef<number | null>(null)
  const last = useRef(0)
  useFrame((_, dt) => {
    const t = simTime()
    const s = egoSAt(world, t) + world.sStart
    const target = world.egoLane(t)
    // the camera eases across when you change lane, and jumps back with the replay
    if (lane.current === null || t < last.current - 1) lane.current = target
    lane.current += (target - lane.current) * (1 - Math.exp(-Math.min(dt, 0.1) * 2.6))
    last.current = t
    const p = frameAt(world.path, s - BACK, lane.current)
    const q = frameAt(world.path, s + AHEAD, lane.current)
    camera.position.set(p.x, UP, p.z)
    camera.lookAt(q.x, 0, q.z)
    camera.updateMatrixWorld()
    // the key light from behind and to the left, a cool light from ahead for the roof lines
    const e = frameAt(world.path, s, target)
    for (const [l, back, side, up] of [
      [key.current, 18, -16, 30],
      [rim.current, -40, 12, 14],
    ] as const) {
      if (!l) continue
      l.position.set(e.x - e.tx * back - e.tz * side, up, e.z - e.tz * back + e.tx * side)
      l.target.position.set(e.x, 0, e.z)
      l.target.updateMatrixWorld()
    }
  })
  return (
    <>
      <directionalLight ref={key} intensity={1.7} color="#eef3f8" />
      <directionalLight ref={rim} intensity={1.1} color="#8fb4dc" />
    </>
  )
}

// ---------------------------------------------------------------------------------------------

export function LaneCanvas({ world, onOpen, className }: { world: World; onOpen: (id: string) => void; className?: string }) {
  const night = world.scenario.time === 'night'
  const mats = useMemo(() => dashMaterials(), [])
  const tags = useMemo<Tags>(
    () => ({
      pins: new Map(),
      stop: { x: 0, y: 0, on: false, text: '', hot: false },
    }),
    [],
  )
  // vehicles near your car only; your position is worked out once per frame
  const near = useMemo(() => {
    let at = -1
    let x = 0
    let z = 0
    return (a: Agent) => {
      const t = simTime()
      if (t !== at) {
        at = t
        const p = world.path.at(egoSAt(world, t) + world.sStart, world.egoLane(t))
        x = p.x
        z = p.z
      }
      const dx = a.x - x
      const dz = a.z - z
      return dx * dx + dz * dz < KEEP * KEEP
    }
  }, [world])
  return (
    <>
      <Frame className={className}>
        <color attach="background" args={[BG]} />
        <fog attach="fog" args={[BG, 135, 215]} />
        <hemisphereLight args={['#b9c8d8', '#0b0e12', 0.85]} />
        <Suspense fallback={null}>
          <Environment files="/assets/hdri/night.hdr" environmentIntensity={0.6} />
        </Suspense>
        <PerspectiveCamera makeDefault fov={FOV} near={1} far={420} />
        <Rig world={world} />
        <Road world={world} />
        <Fleet world={world} night rings={false} materials={mats} paintOf={dashPaint} keep={near} blobs />
        <Markers world={world} near={near} />
        <Suspense fallback={null}>
          <Walkers world={world} xray={false} ambient={false} />
          {world.marks.barricade !== undefined && <BarricadeSet world={world} night={night} />}
          <Hazards world={world} night={night} />
        </Suspense>
        <Pins />
        <Projector world={world} tags={tags} />
        <Composer>
          <Bloom luminanceThreshold={0.85} luminanceSmoothing={0.2} intensity={0.7} mipmapBlur />
          <SMAA />
        </Composer>
      </Frame>
      <TagLayer tags={tags} onOpen={onOpen} />
    </>
  )
}
