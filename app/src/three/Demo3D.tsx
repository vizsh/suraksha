// The 3D layer of "How it works": the car ahead drawn as an x-ray with its sensors, the detection
// box on the person, the cell tower, the SuRaksha cloud stack above the city, the report travelling
// between them, and the area the warning is pushed to. What shows depends on the current beat.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useFrame, useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { simTime } from '../world/clock'
import { sampleAgents, type World } from '../world/scenario'
import { beatElapsed, useDemo } from '../world/demo'
import { BEATS, STAGES, type Focus, type Stage } from '../world/demoScript'
import type { StoryFacts } from '../world/howItWorks'
import { useAtmos } from '../world/atmos'
import { vehicleModels } from './realism/vehicles'
import { EGO_CAM, SENSORS, actors, local, placesFor, type Places } from './demoCamera'

type P3 = [number, number, number]
type Pal = ReturnType<typeof palette>

const RED = '#e0401f'
const GREY = '#8a8f8c'

function palette(night: boolean) {
  return night
    ? { line: '#8fc0e8', fill: '#5d9bd0', ink: '#f4f2ec', soft: '#b9c2c6', packet: '#f7f5ee', tag: 'bg-night/85 text-clay' }
    : { line: '#1f6fb2', fill: '#1f6fb2', ink: '#1c2226', soft: '#565e63', packet: '#1c2226', tag: 'bg-clay/90 text-ink' }
}

const idxOf = (id: string) => BEATS.findIndex((b) => b.id === id)
const I_TOWER = idxOf('tower')
const I_RISE = idxOf('rise')

export function Demo3D({ world }: { world: World }) {
  const ready = useDemo((s) => s.on && !s.loading && !!s.facts)
  const facts = useDemo((s) => s.facts)
  const index = useDemo((s) => s.index)
  const night = useAtmos((s) => s.time !== 'day')
  if (!ready || !facts) return null
  const b = BEATS[index]
  const P = placesFor(world, facts)
  const c = palette(night)
  return (
    <group>
      {b.xray && <ScoutRig world={world} focus={b.focus ?? null} c={c} night={night} />}
      {b.detect === 'scout' && <DetectBox world={world} who="scout" conf={facts.first.conf} from={facts.first.at - 0.9} c={c} />}
      {b.detect === 'ego' && <DetectBox world={world} who="ego" conf={facts.own.conf} from={facts.own.at - 0.05} c={c} />}
      {index >= I_TOWER && <Tower P={P} c={c} />}
      {index >= I_RISE && <CloudStack P={P} stage={b.stage ?? null} c={c} flowing={!!b.cloud} />}
      {b.packet && <Packets key={b.id} kind={b.packet} world={world} facts={facts} P={P} c={c} />}
      {b.oncoming && <Oncoming world={world} facts={facts} P={P} c={c} night={night} />}
      {b.area && <Area world={world} facts={facts} c={c} verdicts={b.id === 'verdicts'} right={P.right} />}
      {b.alert && <EgoRing world={world} />}
    </group>
  )
}

// ---------- shared bits ----------

/** A see-through shell: faint faces, bright where the surface turns away from the eye. */
function xrayMaterial(color: string, base: number, edge: number, power = 2.4) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uBase: { value: base }, uEdge: { value: edge }, uPower: { value: power } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uBase;
      uniform float uEdge;
      uniform float uPower;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
        gl_FragColor = vec4(uColor, uBase + uEdge * f);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

const edgeCache = new Map<string, THREE.EdgesGeometry>()
function edgesOf(key: 'suv' | 'sedan') {
  let e = edgeCache.get(key)
  if (!e) {
    e = new THREE.EdgesGeometry(vehicleModels()[key].paint!, 38)
    edgeCache.set(key, e)
  }
  return e
}

function dynLine(n: number, color: string, opacity: number, dashed = false) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  const m = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, depthTest: false, toneMapped: false, dashSize: 0.5, gapSize: 0.35 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, toneMapped: false })
  const l = new THREE.Line(g, m)
  l.frustumCulled = false
  l.renderOrder = 55
  return l
}
function setLine(l: THREE.Line, pts: P3[]) {
  const a = l.geometry.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < a.count; i++) {
    const p = pts[Math.min(i, pts.length - 1)]
    a.setXYZ(i, p[0], p[1], p[2])
  }
  a.needsUpdate = true
  if (l.material instanceof THREE.LineDashedMaterial) l.computeLineDistances()
}

function ringPoints(r: number, n = 96, y = 0): P3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return [Math.cos(a) * r, y, Math.sin(a) * r] as P3
  })
}

const PIN = new THREE.Vector3()
const PIN_CAM = new THREE.Vector3()

/**
 * DOM pinned to a point in the scene. Like drei's Html, but it keeps one React root for its whole
 * life: drei's makes a new root each time its effect runs, and when development mode runs effects
 * twice the two roots race and can leave the label blank.
 */
function Pin({ at, children }: { at: P3; children: ReactNode }) {
  const gl = useThree((s) => s.gl)
  const group = useRef<THREE.Group>(null)
  const [el] = useState(() => {
    const d = document.createElement('div')
    d.style.cssText = 'position:absolute;top:0;left:0;z-index:12;pointer-events:none;visibility:hidden;will-change:transform'
    return d
  })
  const root = useRef<Root | null>(null)
  const bye = useRef(0)
  const last = useRef('')
  useLayoutEffect(() => {
    window.clearTimeout(bye.current) // mounted again straight away: keep the root
    gl.domElement.parentElement?.appendChild(el)
    root.current ??= createRoot(el)
    return () => {
      el.remove()
      last.current = ''
      const r = root.current
      bye.current = window.setTimeout(() => {
        r?.unmount()
        if (root.current === r) root.current = null
      }, 0)
    }
  }, [el, gl])
  useLayoutEffect(() => {
    root.current?.render(children)
  })
  useFrame(({ camera, size }) => {
    const g = group.current
    if (!g) return
    g.updateWorldMatrix(true, false)
    PIN.setFromMatrixPosition(g.matrixWorld)
    PIN_CAM.copy(PIN).applyMatrix4(camera.matrixWorldInverse)
    let key = 'hidden'
    if (PIN_CAM.z < 0) {
      PIN.project(camera)
      key = `translate3d(${Math.round((PIN.x + 1) * size.width * 0.5)}px,${Math.round((1 - PIN.y) * size.height * 0.5)}px,0)`
    }
    if (key === last.current) return
    last.current = key
    if (key === 'hidden') el.style.visibility = 'hidden'
    else {
      el.style.transform = key
      el.style.visibility = 'visible'
    }
  })
  return <group ref={group} position={at} />
}

/** A label pinned to a point in the scene, with a short leader. */
function Tag({ at, title, sub, c, accent, wide }: { at: P3; title: string; sub?: string; c: Pal; accent?: string; wide?: boolean }) {
  return (
    <Pin at={at}>
      <div className="flex -translate-y-1/2 items-center whitespace-nowrap">
        <span className="h-px w-6" style={{ background: accent ?? c.line }} />
        <span className={'border-l-2 px-2 py-1 leading-tight ' + c.tag} style={{ borderColor: accent ?? c.line }}>
          <span className={'block font-medium ' + (wide ? 'text-[13px]' : 'text-[12px]')} style={{ fontVariationSettings: "'wdth' 92" }}>
            {title}
          </span>
          {sub && <span className="block text-[10.5px] opacity-75">{sub}</span>}
        </span>
      </div>
    </Pin>
  )
}

// ---------- the car ahead, as an x-ray, with its sensors ----------

type SensorKey = keyof typeof SENSORS
type Lit = Exclude<Focus, null>

const GROUPS: Record<Lit, SensorKey[]> = {
  cams: ['frontCam', 'grilleCam', 'leftCam', 'rightCam', 'rearCam'],
  radar: ['radar'],
  motion: ['imu', 'wheelFL', 'wheelFR', 'wheelRL', 'wheelRR', 'steering'],
  position: ['gnss', 'tcu'],
  network: ['gateway', 'head', 'tcu', 'gnss'],
  leftcam: ['leftCam', 'gateway', 'head'],
}

const TAGS: Record<Lit, { at: SensorKey; title: string; sub: string; lift?: number }[]> = {
  cams: [
    { at: 'frontCam', title: 'Front camera', sub: 'behind the mirror, 30 frames a second', lift: 0.25 },
    { at: 'leftCam', title: '360° camera, left mirror', sub: 'fisheye, about 190°' },
    { at: 'grilleCam', title: '360° camera, grille', sub: 'plus right mirror and tailgate' },
  ],
  radar: [{ at: 'radar', title: '77 GHz radar', sub: 'range and closing speed, about 200 m' }],
  motion: [
    { at: 'imu', title: 'IMU, in the airbag unit', sub: '3-axis acceleration and rotation, up to 100 Hz', lift: 0.8 },
    { at: 'wheelFR', title: 'Wheel-speed sensors', sub: 'one per wheel, used by ABS' },
    { at: 'steering', title: 'Steering-angle sensor', sub: 'on the column', lift: -0.35 },
  ],
  position: [
    { at: 'gnss', title: 'GNSS antenna', sub: '1 fix a second, within about 2.5 m', lift: 0.2 },
    { at: 'tcu', title: 'Telematics unit (TCU)', sub: '4G/5G modem, always online' },
  ],
  network: [
    { at: 'gateway', title: 'CAN bus gateway', sub: 'every sensor already on it, 500 kbit/s' },
    { at: 'head', title: 'Head unit', sub: 'runs the SuRaksha edge app', lift: 0.35 },
  ],
  leftcam: [{ at: 'leftCam', title: 'Left 360° camera', sub: 'frames analysed here, then dropped' }],
}

/** Paths the data takes inside the car, per focus. */
function flowsFor(focus: Focus): [SensorKey, SensorKey][] {
  if (focus === 'network')
    return [
      ...(Object.keys(SENSORS) as SensorKey[]).filter((k) => k !== 'gateway' && k !== 'head' && k !== 'tcu' && k !== 'gnss').map((k) => [k, 'gateway'] as [SensorKey, SensorKey]),
      ['gateway', 'head'],
      ['head', 'tcu'],
      ['tcu', 'gnss'],
    ]
  if (focus === 'leftcam')
    return [
      ['leftCam', 'gateway'],
      ['gateway', 'head'],
    ]
  return []
}

function sector(r: number, center: number, width: number) {
  const g = new THREE.CircleGeometry(r, 56, center - width / 2, width)
  g.rotateX(-Math.PI / 2)
  return g
}
function arc(r: number, center: number, width: number) {
  const g = new THREE.RingGeometry(r * 0.985, r, 48, 1, center - width / 2, width)
  g.rotateX(-Math.PI / 2)
  return g
}
/** Directions in the car's frame, as angles of the flattened circle: forward, left, rear, right. */
const DIR = { fwd: -Math.PI / 2, left: 0, rear: Math.PI / 2, right: Math.PI }

function frustum(len: number, hfov: number, vfov: number) {
  const w = Math.tan(hfov / 2) * len
  const h = Math.tan(vfov / 2) * len
  const C: P3[] = [
    [w, h, len],
    [-w, h, len],
    [-w, -h, len],
    [w, -h, len],
  ]
  const tri: number[] = []
  for (let i = 0; i < 4; i++) tri.push(0, 0, 0, ...C[i], ...C[(i + 1) % 4])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3))
  const e: number[] = []
  for (let i = 0; i < 4; i++) e.push(0, 0, 0, ...C[i], ...C[i], ...C[(i + 1) % 4])
  const edges = new THREE.BufferGeometry()
  edges.setAttribute('position', new THREE.Float32BufferAttribute(e, 3))
  return { g, edges }
}

const GEO = {
  node: new THREE.OctahedronGeometry(0.075, 0),
  dot: new THREE.SphereGeometry(0.035, 8, 6),
  wheel: new THREE.TorusGeometry(0.44, 0.01, 6, 40).rotateY(Math.PI / 2),
  camFrustum: frustum(26, (52 * Math.PI) / 180, (30 * Math.PI) / 180),
  surround: sector(6.5, 0, (190 * Math.PI) / 180),
  leftFan: sector(15, DIR.left, (190 * Math.PI) / 180),
  radarLong: sector(60, DIR.fwd, (18 * Math.PI) / 180),
  radarMid: sector(24, DIR.fwd, (70 * Math.PI) / 180),
  radarArc: arc(1, DIR.fwd, (18 * Math.PI) / 180),
}

function ScoutRig({ world, focus, c, night }: { world: World; focus: Focus; c: Pal; night: boolean }) {
  const g = useRef<THREE.Group>(null)
  const model = vehicleModels().suv
  const mats = useMemo(
    () => ({
      shell: xrayMaterial(c.fill, night ? 0.045 : 0.06, night ? 0.62 : 0.72),
      glass: xrayMaterial(c.line, 0.03, 0.4),
      wheel: new THREE.MeshBasicMaterial({ color: c.fill, transparent: true, opacity: 0.2, depthWrite: false }),
    }),
    [c.fill, c.line, night],
  )
  useFrame(() => {
    const a = sampleAgents(world, simTime()).find((x) => x.id === 'scout')
    if (!a || !g.current) return
    g.current.position.set(a.x, 0.02, a.z)
    g.current.rotation.set(0, a.heading, 0)
  })
  return (
    <group ref={g}>
      <mesh geometry={model.paint} material={mats.shell} renderOrder={10} />
      <mesh geometry={model.glass} material={mats.glass} renderOrder={10} />
      <mesh geometry={model.tyre} material={mats.wheel} renderOrder={10} />
      <lineSegments geometry={edgesOf('suv')} renderOrder={11}>
        <lineBasicMaterial color={c.line} transparent opacity={night ? 0.5 : 0.6} depthWrite={false} toneMapped={false} />
      </lineSegments>
      <Sensors focus={focus} c={c} />
    </group>
  )
}

function Sensors({ focus, c }: { focus: Focus; c: Pal }) {
  const lit = new Set(focus ? GROUPS[focus] : [])
  const nodes = useRef<(THREE.Mesh | null)[]>([])
  const keys = Object.keys(SENSORS) as SensorKey[]
  const flows = flowsFor(focus)
  const dots = useRef<THREE.InstancedMesh>(null)
  const tmp = useMemo(() => new THREE.Object3D(), [])
  const arcs = useRef<(THREE.Mesh | null)[]>([])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    keys.forEach((k, i) => {
      const m = nodes.current[i]
      if (m) m.scale.setScalar(lit.has(k) ? 1.25 + Math.sin(t * 4 + i) * 0.25 : 0.8)
    })
    if (dots.current) {
      let n = 0
      flows.forEach(([a, b], i) => {
        const A = SENSORS[a]
        const B = SENSORS[b]
        for (let j = 0; j < 3; j++) {
          const k = (t * 0.7 + i * 0.29 + j / 3) % 1
          tmp.position.set(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k)
          tmp.updateMatrix()
          dots.current!.setMatrixAt(n++, tmp.matrix)
        }
      })
      dots.current.count = n
      dots.current.instanceMatrix.needsUpdate = true
    }
    arcs.current.forEach((m, i) => {
      if (!m) return
      const k = (t * 0.45 + i / 3) % 1
      m.scale.setScalar(2 + k * 58)
      ;(m.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - k)
    })
  })
  const bus = keys.filter((k) => k !== 'gateway')
  return (
    <group>
      {/* the CAN bus: every sensor wired to the gateway */}
      {bus.map((k) => (
        <Line
          key={k}
          points={[SENSORS[k], SENSORS.gateway]}
          color={c.line}
          lineWidth={focus === 'network' || lit.has(k) ? 1.4 : 0.8}
          transparent
          opacity={focus === 'network' ? 0.75 : 0.22}
          depthTest={false}
          renderOrder={12}
        />
      ))}
      {keys.map((k, i) => (
        <mesh key={k} ref={(m) => void (nodes.current[i] = m)} geometry={GEO.node} position={SENSORS[k]} renderOrder={14}>
          <meshBasicMaterial color={lit.has(k) ? c.ink : c.line} transparent opacity={lit.has(k) ? 1 : 0.7} depthTest={false} toneMapped={false} />
        </mesh>
      ))}
      <instancedMesh ref={dots} args={[GEO.dot, undefined, 64]} frustumCulled={false} renderOrder={15}>
        <meshBasicMaterial color={c.ink} depthTest={false} toneMapped={false} />
      </instancedMesh>

      {focus === 'cams' && (
        <>
          <group position={SENSORS.frontCam} rotation-x={0.07}>
            <mesh geometry={GEO.camFrustum.g} renderOrder={9}>
              <meshBasicMaterial color={c.fill} transparent opacity={0.09} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
            <lineSegments geometry={GEO.camFrustum.edges} renderOrder={9}>
              <lineBasicMaterial color={c.line} transparent opacity={0.55} depthWrite={false} />
            </lineSegments>
          </group>
          {(
            [
              ['grilleCam', DIR.fwd],
              ['leftCam', DIR.left],
              ['rightCam', DIR.right],
              ['rearCam', DIR.rear],
            ] as [SensorKey, number][]
          ).map(([k, dir]) => (
            <mesh key={k} geometry={GEO.surround} position={[SENSORS[k][0], 0.09, SENSORS[k][2]]} rotation-y={dir} renderOrder={8}>
              <meshBasicMaterial color={c.fill} transparent opacity={0.13} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          ))}
        </>
      )}
      {focus === 'radar' && (
        <group position={[SENSORS.radar[0], SENSORS.radar[1], SENSORS.radar[2]]}>
          <mesh geometry={GEO.radarLong} renderOrder={8}>
            <meshBasicMaterial color={c.fill} transparent opacity={0.12} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
          <mesh geometry={GEO.radarMid} renderOrder={8}>
            <meshBasicMaterial color={c.fill} transparent opacity={0.08} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <mesh key={i} ref={(m) => void (arcs.current[i] = m)} geometry={GEO.radarArc} renderOrder={9}>
              <meshBasicMaterial color={c.line} transparent opacity={0.6} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          ))}
        </group>
      )}
      {focus === 'motion' && (
        <>
          {(['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'] as SensorKey[]).map((k) => (
            <mesh key={k} geometry={GEO.wheel} position={SENSORS[k]} renderOrder={13}>
              <meshBasicMaterial color={c.line} transparent opacity={0.75} depthTest={false} toneMapped={false} />
            </mesh>
          ))}
          {(
            [
              [0.6, 0, 0],
              [0, 0.6, 0],
              [0, 0, 0.6],
            ] as P3[]
          ).map((d, i) => (
            <Line key={i} points={[SENSORS.imu, [SENSORS.imu[0] + d[0], SENSORS.imu[1] + d[1], SENSORS.imu[2] + d[2]]]} color={c.ink} lineWidth={2} depthTest={false} renderOrder={13} />
          ))}
        </>
      )}
      {focus === 'position' &&
        (
          [
            [-14, 60, 10],
            [12, 60, 16],
            [18, 60, -12],
            [-9, 60, -18],
          ] as P3[]
        ).map((d, i) => (
          <Line
            key={i}
            points={[SENSORS.gnss, [SENSORS.gnss[0] + d[0], SENSORS.gnss[1] + d[1], SENSORS.gnss[2] + d[2]]]}
            color={c.line}
            lineWidth={1}
            dashed
            dashSize={0.8}
            gapSize={0.6}
            transparent
            opacity={0.7}
            renderOrder={13}
          />
        ))}
      {focus === 'leftcam' && (
        <mesh geometry={GEO.leftFan} position={[SENSORS.leftCam[0], 0.1, SENSORS.leftCam[2]]} renderOrder={8}>
          <meshBasicMaterial color={c.fill} transparent opacity={0.16} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {focus &&
        TAGS[focus].map((tg) => {
          const p = SENSORS[tg.at]
          return <Tag key={tg.at} at={[p[0], p[1] + (tg.lift ?? 0), p[2]]} title={tg.title} sub={tg.sub} c={c} />
        })}
    </group>
  )
}

// ---------- the person, as the detector sees them ----------

const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 1, 0.7).translate(0, 0.5, 0))

function DetectBox({ world, who, conf, from, c }: { world: World; who: 'scout' | 'ego'; conf: number; from: number; c: Pal }) {
  const box = useRef<THREE.LineSegments>(null)
  const label = useRef<THREE.Group>(null)
  const sight = useMemo(() => dynLine(2, c.line, 0.9, true), [c.line])
  const [hits, setHits] = useState(0)
  const hitsRef = useRef(0)
  useFrame(() => {
    const t = simTime()
    const A = actors(world, t)
    const vis = t >= from && !!A.ped
    if (box.current) box.current.visible = vis
    if (label.current) label.current.visible = vis
    sight.visible = vis
    if (!vis || !A.ped) return
    const h = (A.ped.height ?? 1.7) + 0.12
    box.current!.position.set(A.ped.x, 0.02, A.ped.z)
    box.current!.rotation.y = A.ped.heading
    box.current!.scale.set(1, h, 1)
    label.current!.position.set(A.ped.x, h + 0.35, A.ped.z)
    const src = who === 'scout' ? (A.scout ? local(A.scout, ...SENSORS.leftCam) : null) : A.ego ? local(A.ego, ...EGO_CAM) : null
    if (src) setLine(sight, [src, [A.ped.x, h * 0.62, A.ped.z]])
    const n = who === 'scout' ? Math.min(3, 1 + Math.floor((t - from) / 0.4)) : 3
    if (n !== hitsRef.current) {
      hitsRef.current = n
      setHits(n)
    }
  })
  const sub = who === 'scout' ? (hits >= 3 ? '3 of 3 sightings in 2 s: report' : `${hits} of 3 sightings`) : 'your own front camera'
  return (
    <group>
      <lineSegments ref={box} geometry={boxEdges} renderOrder={56}>
        <lineBasicMaterial color={c.ink} depthTest={false} toneMapped={false} />
      </lineSegments>
      <primitive object={sight} />
      <group ref={label}>
        <Tag at={[0, 0, 0]} title={`Person ${conf.toFixed(2)}`} sub={sub} c={c} />
      </group>
    </group>
  )
}

// ---------- the roadside cell tower ----------

function towerGeometry(h: number) {
  const p: number[] = []
  const levels = 8
  const half = (y: number) => 1.7 + (0.55 - 1.7) * (y / h)
  const corner = (y: number, i: number): P3 => {
    const s = half(y)
    return [i === 0 || i === 3 ? -s : s, y, i < 2 ? -s : s]
  }
  const seg = (a: P3, b: P3) => p.push(...a, ...b)
  for (let l = 0; l < levels; l++) {
    const y0 = (h * l) / levels
    const y1 = (h * (l + 1)) / levels
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      seg(corner(y0, i), corner(y1, i))
      seg(corner(y1, i), corner(y1, j))
      seg(corner(y0, i), corner(y1, j))
      seg(corner(y0, j), corner(y1, i))
    }
  }
  seg([0, h, 0], [0, h + 5, 0])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  return g
}
const TOWER_H = 32
const towerGeo = towerGeometry(TOWER_H)
const panelGeo = new THREE.BoxGeometry(0.4, 1.9, 0.14)

function Tower({ P, c }: { P: Places; c: Pal }) {
  const waves = useRef<(THREE.Mesh | null)[]>([])
  useFrame(({ clock }) => {
    waves.current.forEach((m, i) => {
      if (!m) return
      const k = (clock.elapsedTime * 0.5 + i / 3) % 1
      m.scale.setScalar(1 + k * 14)
      ;(m.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k)
    })
  })
  return (
    <group position={[P.tower.x, 0, P.tower.z]} rotation-y={P.hz.heading}>
      <lineSegments geometry={towerGeo}>
        <lineBasicMaterial color={c.soft} transparent opacity={0.95} toneMapped={false} />
      </lineSegments>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2
        return (
          <mesh key={i} geometry={panelGeo} position={[Math.sin(a) * 0.85, TOWER_H - 1.6, Math.cos(a) * 0.85]} rotation-y={a}>
            <meshStandardMaterial color="#d9d4c8" roughness={0.7} />
          </mesh>
        )
      })}
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => void (waves.current[i] = m)} position-y={TOWER_H - 1.6} rotation-x={-Math.PI / 2} renderOrder={20}>
          <ringGeometry args={[0.96, 1, 48]} />
          <meshBasicMaterial color={c.line} transparent opacity={0.4} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      ))}
      <Tag at={[1.2, TOWER_H - 3, 0]} title="Cell tower" sub="4G/5G, the nearest cell" c={c} />
    </group>
  )
}

// ---------- the SuRaksha cloud, a stack of stages above the city ----------

function CloudStack({ P, stage, c, flowing }: { P: Places; stage: Stage | null; c: Pal; flowing: boolean }) {
  const { w, d, ys } = P.cloud
  const slab = useMemo(() => new THREE.BoxGeometry(w, 1, d), [w, d])
  const edges = useMemo(() => new THREE.EdgesGeometry(slab), [slab])
  const ai = stage ? STAGES.findIndex((s) => s.id === stage) : -1
  const dots = useRef<(THREE.Mesh | null)[]>([])
  useFrame(({ clock }) => {
    const top = ai >= 0 ? ys[ai] : ys[ys.length - 1]
    const span = Math.max(1, top - ys[0])
    dots.current.forEach((m, i) => {
      if (!m) return
      m.visible = flowing
      const k = (clock.elapsedTime * 0.35 + i / 4) % 1
      m.position.y = ys[0] + k * span
    })
  })
  return (
    <group position={[P.cloud.x, 0, P.cloud.z]} rotation-y={P.cloud.heading}>
      {STAGES.map((s, i) => {
        const on = i === ai
        return (
          <group key={s.id} position-y={ys[i]}>
            <mesh geometry={slab} renderOrder={6}>
              <meshBasicMaterial color={c.fill} transparent opacity={on ? 0.5 : 0.1} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <lineSegments geometry={edges} renderOrder={7}>
              <lineBasicMaterial color={on ? c.ink : c.line} transparent opacity={on ? 1 : 0.55} depthWrite={false} toneMapped={false} />
            </lineSegments>
            <Pin at={[w / 4, 0, d / 2 + 3]}>
              <div className={'flex -translate-x-full -translate-y-1/2 items-baseline gap-2 whitespace-nowrap text-right transition-opacity duration-500 ' + (ai < 0 || on ? 'opacity-100' : 'opacity-45')}>
                <span className={'px-1.5 py-0.5 leading-tight ' + (on ? c.tag : '')} style={{ color: on ? undefined : c.ink }}>
                  <span className="block text-[13px] font-semibold" style={{ fontVariationSettings: "'wdth' 110" }}>
                    {s.title}
                  </span>
                  {on && <span className="block w-[min(220px,36vw)] whitespace-normal text-[11px] leading-snug opacity-80">{s.line}</span>}
                </span>
                <span className="figures text-[10px]" style={{ color: c.line }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
              </div>
            </Pin>
          </group>
        )
      })}
      <Line points={[[0, ys[0], 0], [0, ys[ys.length - 1], 0]]} color={c.line} lineWidth={1.2} transparent opacity={0.8} renderOrder={7} />
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(m) => void (dots.current[i] = m)} renderOrder={8}>
          <octahedronGeometry args={[1.1, 0]} />
          <meshBasicMaterial color={c.packet} toneMapped={false} />
        </mesh>
      ))}
      <Tag at={[0, ys[ys.length - 1] + 10, 0]} title="SuRaksha cloud" sub="hosted in India, split by map area" c={c} wide />
    </group>
  )
}

// ---------- reports travelling: car to tower to cloud, and back down ----------

interface Hop {
  pts: P3[]
  size: number
  dur: number
  delay?: number
  repeat?: number
  hold?: boolean
}

function Packets({ kind, world, facts, P, c }: { kind: 'up' | 'cloud' | 'second' | 'down'; world: World; facts: StoryFacts; P: Places; c: Pal }) {
  const hops = useMemo<Hop[]>(() => {
    const top: P3 = [P.tower.x, TOWER_H + 1, P.tower.z]
    const ingest: P3 = [P.cloud.x, P.cloud.ys[0] - 0.6, P.cloud.z]
    const push: P3 = [P.cloud.x - P.right[0] * (P.cloud.w / 2), P.cloud.ys[P.cloud.ys.length - 1], P.cloud.z - P.right[1] * (P.cloud.w / 2)]
    if (kind === 'up') {
      const sc = actors(world, facts.first.at).scout
      const from: P3 = sc ? local(sc, ...SENSORS.gnss) : [P.hz.x, 2, P.hz.z]
      return [{ pts: [from, top], size: 0.8, dur: 1.5, delay: 0.5, repeat: 3 }]
    }
    if (kind === 'cloud') return [{ pts: [top, ingest], size: 2.6, dur: 3.4, delay: 0.5 }]
    if (kind === 'second') {
      const roof: P3 = [P.oncoming.x, 1.6, P.oncoming.z]
      return [{ pts: [roof, top, ingest], size: 4.2, dur: 2.8, delay: 0.3, repeat: 4.2 }]
    }
    const all = sampleAgents(world, facts.second.at)
    const cars = facts.area
      .map((a) => all.find((x) => x.id === a.id))
      .filter((a): a is NonNullable<typeof a> => !!a)
      .map((a) => [a.x, 2, a.z] as P3)
    return [{ pts: [push, top], size: 5, dur: 1.3, delay: 0.2, hold: false }, ...cars.map((p) => ({ pts: [top, p], size: 4.5, dur: 1.3, delay: 1.5, hold: true }))]
  }, [kind, world, facts, P])
  return (
    <group>
      {hops.map((h, i) => (
        <Packet key={i} hop={h} c={c} />
      ))}
    </group>
  )
}

function Packet({ hop, c }: { hop: Hop; c: Pal }) {
  const { pts, size, dur, delay = 0, repeat = 0, hold = false } = hop
  const cum = useMemo(() => {
    const out = [0]
    for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]))
    return out
  }, [pts])
  const total = cum[cum.length - 1] || 1
  const mesh = useRef<THREE.Mesh>(null)
  const trail = useMemo(() => dynLine(14, c.ink, 0.95), [c.ink])
  const at = (k: number): P3 => {
    const d = Math.min(1, Math.max(0, k)) * total
    let i = 1
    while (i < cum.length - 1 && cum[i] < d) i++
    const seg = cum[i] - cum[i - 1] || 1
    const u = (d - cum[i - 1]) / seg
    const a = pts[i - 1]
    const b = pts[i]
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
  }
  useFrame(() => {
    let u = beatElapsed() - delay
    if (repeat > 0 && u > 0) u %= repeat
    const k = u / dur
    const show = u >= 0 && (k <= 1 || hold)
    if (mesh.current) mesh.current.visible = show
    trail.visible = show && k < 1
    if (!show || !mesh.current) return
    const kk = Math.min(1, k)
    mesh.current.position.set(...at(kk))
    mesh.current.rotation.y += 0.05
    const tail = Math.max(0, kk - 0.18)
    setLine(
      trail,
      Array.from({ length: 14 }, (_, j) => at(tail + ((kk - tail) * j) / 13)),
    )
  })
  return (
    <group>
      <Line points={pts} color={c.line} lineWidth={1.5} dashed dashSize={size * 1.4} gapSize={size} transparent opacity={0.7} depthTest={false} renderOrder={50} />
      <mesh ref={mesh} renderOrder={60}>
        <octahedronGeometry args={[size, 0]} />
        <meshBasicMaterial color={c.packet} depthTest={false} toneMapped={false} />
      </mesh>
      <primitive object={trail} />
    </group>
  )
}

// ---------- the oncoming car that agrees ----------

function Oncoming({ world, facts, P, c, night }: { world: World; facts: StoryFacts; P: Places; c: Pal; night: boolean }) {
  const model = vehicleModels().sedan
  const mat = useMemo(() => xrayMaterial(c.fill, night ? 0.05 : 0.07, 0.7), [c.fill, night])
  const ped = actors(world, facts.second.at).ped
  const cam = local({ x: P.oncoming.x, z: P.oncoming.z, heading: P.oncoming.heading }, 0, 1.35, 0.2)
  return (
    <group>
      <group position={[P.oncoming.x, 0.02, P.oncoming.z]} rotation-y={P.oncoming.heading}>
        <mesh geometry={model.paint} material={mat} renderOrder={10} />
        <mesh geometry={model.glass} material={mat} renderOrder={10} />
        <lineSegments geometry={edgesOf('sedan')} renderOrder={11}>
          <lineBasicMaterial color={c.line} transparent opacity={0.6} depthWrite={false} toneMapped={false} />
        </lineSegments>
        <Tag at={[0, 2.4, 0]} title="Oncoming car" sub={`${facts.second.sourceId}, its camera: person ${facts.second.conf.toFixed(2)}`} c={c} wide />
      </group>
      {ped && <Line points={[cam, [ped.x, 1.1, ped.z]]} color={c.line} lineWidth={1.2} dashed dashSize={0.8} gapSize={0.5} transparent opacity={0.85} depthTest={false} renderOrder={55} />}
    </group>
  )
}

// ---------- the area the warning is pushed to, and each car's own verdict ----------

const ringGeo = new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2)

function Area({ world, facts, c, verdicts, right }: { world: World; facts: StoryFacts; c: Pal; verdicts: boolean; right: [number, number] }) {
  const circle = useMemo(() => ringPoints(facts.areaRadius, 180, 0.6), [facts.areaRadius])
  const rings = useRef<(THREE.Mesh | null)[]>([])
  const egoTag = useRef<THREE.Group>(null)
  const P = { x: facts.atSecond.pos[0], z: facts.atSecond.pos[1] }
  useFrame(({ camera }) => {
    const all = sampleAgents(world, simTime())
    const show = verdicts || beatElapsed() > 2.8
    facts.area.forEach((car, i) => {
      const m = rings.current[i]
      if (!m) return
      const a = all.find((x) => x.id === car.id)
      m.visible = show && !!a
      if (!a) return
      m.position.set(a.x, 0.5, a.z)
      m.scale.setScalar(Math.max(3.4, camera.position.distanceTo(m.position) * 0.013))
      if (car.id === 'ego' && egoTag.current) egoTag.current.position.set(a.x, 3, a.z)
    })
  })
  const ego = facts.area.find((x) => x.id === 'ego')
  return (
    <group>
      <group position={[P.x, 0, P.z]}>
        <Line points={circle} color={c.line} lineWidth={2} dashed dashSize={12} gapSize={7} transparent opacity={0.9} depthTest={false} renderOrder={40} />
        <Tag at={[-right[0] * facts.areaRadius, 2, -right[1] * facts.areaRadius]} title={`Area: ${facts.areaRadius} m around the hazard`} sub={`${facts.area.length} connected cars receive it`} c={c} wide />
      </group>
      {facts.area.map((car, i) => {
        const color = !verdicts ? c.line : car.verdict === 'warn' ? RED : car.verdict === 'past' ? GREY : c.line
        return (
          <mesh key={car.id} ref={(m) => void (rings.current[i] = m)} geometry={ringGeo} renderOrder={45} visible={false}>
            <meshBasicMaterial color={color} transparent opacity={0.95} depthTest={false} toneMapped={false} side={THREE.DoubleSide} />
          </mesh>
        )
      })}
      {verdicts && ego && (
        <group ref={egoTag}>
          <Tag
            at={[0, 0, 0]}
            title={`Your car: ${ego.tier ?? 'not shown'}`}
            sub={`${Math.round(facts.egoSecond.ahead)} m behind it, ${facts.egoSecond.ttr.toFixed(1)} s away`}
            c={c}
            accent={RED}
            wide
          />
        </group>
      )}
    </group>
  )
}

function EgoRing({ world }: { world: World }) {
  const m = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const a = sampleAgents(world, simTime()).find((x) => x.id === 'ego')
    if (!a || !m.current) return
    const k = (clock.elapsedTime * 0.8) % 1
    m.current.position.set(a.x, 0.3, a.z)
    m.current.scale.setScalar(3 + k * 3)
    ;(m.current.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k)
  })
  return (
    <mesh ref={m} geometry={ringGeo} renderOrder={45}>
      <meshBasicMaterial color={RED} transparent opacity={0.9} depthTest={false} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  )
}
