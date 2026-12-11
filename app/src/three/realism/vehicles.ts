// Procedural vehicle models: no downloads, physically based materials.
// Local frame: +z forward, +y up, origin on the ground at the vehicle centre.
// Each model is a set of parts, one geometry per material, so every part can be instanced.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export type PartKind = 'paint' | 'glass' | 'tyre' | 'rim' | 'head' | 'tail' | 'trim' | 'accent' | 'rider' | 'hide' | 'blinkL' | 'blinkR'
export type Model = Partial<Record<PartKind, THREE.BufferGeometry>>
export type VariantKey = 'hatch' | 'sedan' | 'suv' | 'bus' | 'auto' | 'bike' | 'cow' | 'cowLying'

function rbox(w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0) {
  const g = new RoundedBoxGeometry(w, h, d, 3, r)
  g.translate(x, y, z)
  return g.toNonIndexed()
}
function box(w: number, h: number, d: number, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return g.toNonIndexed()
}

/** Pull the top vertices of a box inward to make a sloped glasshouse or hood. */
function taper(g: THREE.BufferGeometry, yAbove: number, kx: number, kzFront: number, kzBack: number, cz: number) {
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    if (y <= yAbove) continue
    p.setX(i, p.getX(i) * kx)
    const z = p.getZ(i) - cz
    p.setZ(i, cz + z * (z > 0 ? kzFront : kzBack))
  }
  g.computeVertexNormals()
  return g
}

function wheels(xs: number[], zs: number[], r: number, w: number) {
  const tyres: THREE.BufferGeometry[] = []
  const rims: THREE.BufferGeometry[] = []
  for (const x of xs)
    for (const z of zs) {
      const t = new THREE.CylinderGeometry(r, r, w, 22, 1)
      t.rotateZ(Math.PI / 2)
      t.translate(x, r, z)
      tyres.push(t.toNonIndexed())
      const rim = new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 14, 1)
      rim.rotateZ(Math.PI / 2)
      rim.translate(x + Math.sign(x) * 0.005, r, z)
      rims.push(rim.toNonIndexed())
    }
  return { tyre: mergeGeometries(tyres)!, rim: mergeGeometries(rims)! }
}

const merge = (gs: THREE.BufferGeometry[]) => {
  const m = mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!
  m.computeVertexNormals()
  return m
}

/** Proportions of a car's side profile, in metres. */
export interface CarSpec {
  L: number
  W: number
  sill: number // bottom edge of the body
  nose: number // top of the front bumper
  hood: number // hood height at its front edge
  belt: number // beltline at the windshield base
  beltRear: number // beltline at the rear
  roof: number
  wsBase: number // windshield base, from the front
  wsTop: number // windshield top, from the front
  roofEnd: number // end of the roof, from the rear
  glassEnd: number // bottom of the rear glass, from the rear
  wheelR: number
  wheelZ: number // wheel centres from the middle, as a share of the length
}

const HATCH: CarSpec = { L: 3.85, W: 1.73, sill: 0.3, nose: 0.6, hood: 0.8, belt: 0.92, beltRear: 0.98, roof: 1.52, wsBase: 1.0, wsTop: 1.78, roofEnd: 0.38, glassEnd: 0.12, wheelR: 0.31, wheelZ: 0.32 }
const SEDAN: CarSpec = { L: 4.45, W: 1.76, sill: 0.28, nose: 0.58, hood: 0.76, belt: 0.9, beltRear: 0.98, roof: 1.47, wsBase: 1.3, wsTop: 2.1, roofEnd: 1.05, glassEnd: 0.6, wheelR: 0.31, wheelZ: 0.31 }
const SUV: CarSpec = { L: 4.4, W: 1.82, sill: 0.42, nose: 0.8, hood: 1.0, belt: 1.08, beltRear: 1.12, roof: 1.74, wsBase: 1.15, wsTop: 1.85, roofEnd: 0.2, glassEnd: 0.12, wheelR: 0.36, wheelZ: 0.32 }
/** The car proportions, for anything that needs to place parts on a car (the x-ray in How it works). */
export const CAR_SPECS = { hatch: HATCH, sedan: SEDAN, suv: SUV } as const

/** A side profile (z forward, y up) extruded across the width with rounded edges, centred on x. */
function extrudeSide(shape: THREE.Shape, width: number, bevel: number) {
  const depth = Math.max(0.01, width - 2 * bevel)
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 4, curveSegments: 12 })
  g.rotateY(-Math.PI / 2)
  g.translate(depth / 2, 0, 0)
  return g
}

/** Smooth shading across a part, without texture coordinates, ready to merge with other smooth parts. */
function smooth(g: THREE.BufferGeometry) {
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  const m = mergeVertices(g, 1e-4)
  m.computeVertexNormals()
  return m.toNonIndexed()
}

/** A car from its side profile: a sculpted body with wheel arches, a dark glasshouse that narrows to
 * the roof, a painted roof, shaped lamps, grille, sills and mirrors. */
function car(c: CarSpec): Model {
  const { L, W } = c
  const k = 0.08 * 0.8 // the bevel grows the outline by this much
  const zf = L / 2 - k
  const zr = -L / 2 + k
  const sill = c.sill + k

  // the body below the windows
  const b = new THREE.Shape()
  b.moveTo(zf - 0.16, sill)
  b.quadraticCurveTo(zf, sill + 0.01, zf, sill + 0.16)
  b.lineTo(zf - 0.02, c.nose - k)
  b.quadraticCurveTo(zf - 0.05, c.hood - k, zf - 0.32, c.hood - k + 0.02)
  b.quadraticCurveTo(zf - c.wsBase * 0.62, c.belt - k - 0.01, zf - c.wsBase, c.belt - k)
  b.lineTo(zr + 0.22, c.beltRear - k)
  b.quadraticCurveTo(zr + 0.01, c.beltRear - k - 0.01, zr, c.beltRear - k - 0.18)
  b.lineTo(zr + 0.02, sill + 0.18)
  b.quadraticCurveTo(zr, sill, zr + 0.16, sill)
  for (const zw of [-L * c.wheelZ, L * c.wheelZ]) {
    const ra = c.wheelR + 0.07 + k
    const a = Math.asin(Math.max(-0.99, Math.min(0.99, (sill - c.wheelR) / ra)))
    b.lineTo(zw - ra * Math.cos(a), sill)
    b.absarc(zw, c.wheelR, ra, Math.PI - a, a, true)
  }
  b.lineTo(zf - 0.16, sill)
  const body = smooth(extrudeSide(b, W, 0.08))

  // the glasshouse, starting inside the body so no gap shows
  const g = new THREE.Shape()
  const wb = zf - c.wsBase
  const wt = zf - c.wsTop
  const re = zr + c.roofEnd
  const ge = zr + c.glassEnd
  g.moveTo(wb + 0.08, c.belt - 0.1)
  g.lineTo(wb + 0.02, c.belt - 0.02)
  g.quadraticCurveTo(wt + 0.1, c.roof - 0.03, wt - 0.14, c.roof - 0.04)
  g.lineTo(re + 0.14, c.roof - 0.06)
  g.quadraticCurveTo(re - 0.02, c.roof - 0.07, re - 0.08, c.roof - 0.16)
  g.lineTo(ge, c.beltRear - 0.02)
  g.lineTo(ge + 0.06, c.beltRear - 0.1)
  g.lineTo(wb + 0.08, c.belt - 0.1)
  const glassGeo = extrudeSide(g, W * 0.9, 0.06)
  // tumblehome: the windows lean in toward the roof
  const pos = glassGeo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    if (y > c.belt) pos.setX(i, pos.getX(i) * (1 - 0.15 * Math.min(1, (y - c.belt) / (c.roof - c.belt))))
  }
  const glass = smooth(glassGeo)

  // a painted roof on top of the glass
  const rf = new THREE.Shape()
  rf.moveTo(wt - 0.02, c.roof - 0.07)
  rf.quadraticCurveTo(wt - 0.12, c.roof + 0.01, wt - 0.32, c.roof + 0.01)
  rf.lineTo(re + 0.2, c.roof - 0.01)
  rf.quadraticCurveTo(re + 0.06, c.roof - 0.02, re + 0.02, c.roof - 0.09)
  rf.lineTo(wt - 0.02, c.roof - 0.07)
  const roof = smooth(extrudeSide(rf, W * 0.79, 0.035))

  // mirrors, in body colour
  const mirrors = [1, -1].map((x) => smooth(rbox(0.16, 0.11, 0.1, 0.035, x * (W / 2 + 0.05), c.belt + 0.07, wb - 0.12)))

  const { tyre, rim } = wheels([-W / 2 + 0.15, W / 2 - 0.15], [L * c.wheelZ, -L * c.wheelZ], c.wheelR, 0.21)
  const hy = c.hood - 0.09
  const ty = c.beltRear - 0.16
  const head = merge([rbox(0.44, 0.1, 0.2, 0.03, -W / 2 + 0.34, hy, zf - 0.12), rbox(0.44, 0.1, 0.2, 0.03, W / 2 - 0.34, hy, zf - 0.12)])
  const tail = merge([rbox(0.4, 0.12, 0.14, 0.03, -W / 2 + 0.3, ty, zr + 0.04), rbox(0.4, 0.12, 0.14, 0.03, W / 2 - 0.3, ty, zr + 0.04)])
  const trim = merge([
    rbox(W * 0.42, 0.13, 0.12, 0.03, 0, c.nose - 0.06, zf - 0.03), // grille
    rbox(W * 0.62, 0.1, 0.1, 0.03, 0, sill + 0.1, zf - 0.02), // lower intake
    rbox(W * 0.84, 0.12, 0.1, 0.03, 0, sill + 0.08, zr + 0.02), // rear diffuser
    box(0.04, 0.07, L * 0.36, W / 2 - 0.01, sill + 0.03, 0), // sills
    box(0.04, 0.07, L * 0.36, -W / 2 + 0.01, sill + 0.03, 0),
  ])
  const side = (x: number) => merge([box(0.1, 0.07, 0.16, x * (W / 2 - 0.1), hy - 0.01, zf - 0.13), box(0.1, 0.1, 0.12, x * (W / 2 - 0.07), ty, zr + 0.04), box(0.03, 0.04, 0.1, x * (W / 2 + 0.005), c.belt - 0.12, zf - 0.75)])
  return { paint: mergeGeometries([body, roof, ...mirrors])!, glass, tyre, rim, head, tail, trim, blinkL: side(1), blinkR: side(-1) }
}

function bus(): Model {
  const L = 11.6
  const W = 2.55
  const body = rbox(W, 2.4, L, 0.18, 0, 1.55, 0)
  const roof = rbox(W * 0.96, 0.25, L * 0.96, 0.1, 0, 2.86, 0)
  const glass = merge([box(W + 0.02, 0.95, L * 0.82, 0, 2.05, -0.4), box(W * 0.9, 1.1, 0.06, 0, 2.0, L / 2 + 0.01)])
  const { tyre, rim } = wheels([-W / 2 + 0.2, W / 2 - 0.2], [L * 0.32, -L * 0.3], 0.5, 0.32)
  const head = merge([box(0.35, 0.16, 0.05, -0.85, 0.75, L / 2 + 0.02), box(0.35, 0.16, 0.05, 0.85, 0.75, L / 2 + 0.02)])
  const tail = merge([box(0.25, 0.4, 0.05, -1.05, 0.95, -L / 2 - 0.02), box(0.25, 0.4, 0.05, 1.05, 0.95, -L / 2 - 0.02)])
  const accent = box(1.6, 0.26, 0.05, 0, 2.66, L / 2 + 0.03) // lit destination board
  const trim = box(W + 0.02, 0.18, L, 0, 0.42, 0)
  const side = (x: number) => merge([box(0.16, 0.12, 0.05, x * 1.15, 0.75, L / 2 + 0.02), box(0.18, 0.16, 0.05, x * 1.05, 1.35, -L / 2 - 0.02), box(0.04, 0.1, 0.2, x * (W / 2 + 0.01), 0.75, L * 0.42)])
  return { paint: body, trim: merge([roof, trim]), glass, tyre, rim, head, tail, accent, blinkL: side(1), blinkR: side(-1) }
}

function auto(): Model {
  const lower = taper(rbox(1.3, 0.75, 2.5, 0.2, 0, 0.62, 0), 0.62, 0.96, 0.7, 1, 0)
  const canopy = rbox(1.36, 0.9, 1.9, 0.22, 0, 1.45, -0.2)
  const t1 = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 18)
  t1.rotateZ(Math.PI / 2)
  const front = t1.clone().translate(0, 0.22, 1.05)
  const rl = t1.clone().translate(-0.55, 0.22, -0.8)
  const rr = t1.clone().translate(0.55, 0.22, -0.8)
  const rims = [front, rl, rr].map((g) => g.clone().scale(1.02, 0.6, 0.6))
  const glass = box(1.0, 0.45, 0.05, 0, 1.4, 0.78)
  return {
    trim: lower, // Mumbai autos: black lower body
    accent: canopy, // and a yellow canopy
    glass,
    tyre: merge([front, rl, rr]),
    rim: merge(rims),
    head: box(0.2, 0.12, 0.05, 0, 0.85, 1.26),
    tail: merge([box(0.12, 0.08, 0.04, -0.5, 0.6, -1.26), box(0.12, 0.08, 0.04, 0.5, 0.6, -1.26)]),
    blinkL: merge([box(0.09, 0.07, 0.04, 0.42, 0.85, 1.2), box(0.08, 0.07, 0.04, 0.5, 0.72, -1.26)]),
    blinkR: merge([box(0.09, 0.07, 0.04, -0.42, 0.85, 1.2), box(0.08, 0.07, 0.04, -0.5, 0.72, -1.26)]),
  }
}

function bike(): Model {
  const frame = merge([rbox(0.28, 0.32, 1.25, 0.1, 0, 0.62, 0), rbox(0.3, 0.12, 0.6, 0.05, 0, 0.84, -0.15)])
  const t = new THREE.TorusGeometry(0.29, 0.07, 10, 22)
  t.rotateY(Math.PI / 2)
  const tyre = merge([t.clone().translate(0, 0.33, 0.66), t.clone().translate(0, 0.33, -0.62)])
  const torso = new THREE.CapsuleGeometry(0.19, 0.5, 4, 10).translate(0, 1.25, -0.1)
  torso.rotateX(0.18)
  const helmet = new THREE.SphereGeometry(0.15, 14, 10).translate(0, 1.72, 0.02)
  const legs = merge([new THREE.CapsuleGeometry(0.08, 0.5, 3, 8).rotateX(1.2).translate(-0.17, 0.82, 0.12), new THREE.CapsuleGeometry(0.08, 0.5, 3, 8).rotateX(1.2).translate(0.17, 0.82, 0.12)])
  return {
    paint: frame,
    tyre,
    rim: tyre.clone().scale(0.5, 0.5, 0.5).translate(0, 0.16, 0),
    rider: merge([torso, legs]),
    accent: helmet,
    head: box(0.14, 0.1, 0.05, 0, 0.92, 0.68),
    tail: box(0.12, 0.06, 0.04, 0, 0.86, -0.66),
    blinkL: merge([box(0.06, 0.05, 0.05, 0.2, 0.92, 0.64), box(0.05, 0.05, 0.05, 0.16, 0.86, -0.64)]),
    blinkR: merge([box(0.06, 0.05, 0.05, -0.2, 0.92, 0.64), box(0.05, 0.05, 0.05, -0.16, 0.86, -0.64)]),
  }
}

/** An Indian zebu cow: humped shoulders, dewlap, short horns. Standing, or lying with legs folded. */
function cow(lying: boolean): Model {
  const y = lying ? 0.42 : 1.02
  const body = rbox(0.72, 0.78, 1.75, 0.3, 0, y, -0.05)
  const hump = new THREE.SphereGeometry(0.24, 12, 8).scale(1, 0.9, 1.2).translate(0, y + 0.42, 0.55)
  const neck = rbox(0.34, 0.5, 0.5, 0.14, 0, y + 0.12, 0.95)
  neck.rotateX(lying ? -0.2 : 0.35)
  const head = rbox(0.3, 0.34, 0.5, 0.12, 0, y + (lying ? 0.38 : 0.06), lying ? 1.2 : 1.28)
  const dewlap = rbox(0.12, 0.34, 0.4, 0.05, 0, y - 0.28, 0.8)
  const ears = merge([box(0.22, 0.06, 0.12, -0.22, y + (lying ? 0.48 : 0.18), lying ? 1.08 : 1.15), box(0.22, 0.06, 0.12, 0.22, y + (lying ? 0.48 : 0.18), lying ? 1.08 : 1.15)])
  const tail = new THREE.CapsuleGeometry(0.035, 0.7, 3, 6).translate(0, y - 0.1, -0.95)
  const hideParts = [body, hump, neck, head, dewlap, ears, tail]
  const dark: THREE.BufferGeometry[] = []
  for (const x of [-0.13, 0.13]) dark.push(new THREE.ConeGeometry(0.04, 0.2, 6).rotateX(-0.5).rotateZ(x > 0 ? -0.5 : 0.5).translate(x, y + (lying ? 0.62 : 0.32), lying ? 1.12 : 1.2))
  if (!lying) {
    for (const x of [-0.22, 0.22])
      for (const z of [-0.62, 0.55]) {
        hideParts.push(new THREE.CapsuleGeometry(0.075, 0.62, 3, 8).translate(x, 0.42, z))
        dark.push(new THREE.CylinderGeometry(0.075, 0.08, 0.08, 8).translate(x, 0.04, z))
      }
  } else {
    // folded legs tucked under the body
    for (const x of [-0.36, 0.36]) hideParts.push(new THREE.CapsuleGeometry(0.08, 0.5, 3, 8).rotateX(Math.PI / 2).translate(x, 0.12, 0.1))
  }
  return { hide: merge(hideParts), tyre: merge(dark) }
}

let cache: Record<VariantKey, Model> | null = null
export function vehicleModels(): Record<VariantKey, Model> {
  cache ??= {
    hatch: car(HATCH),
    sedan: car(SEDAN),
    suv: car(SUV),
    bus: bus(),
    auto: auto(),
    bike: bike(),
    cow: cow(false),
    cowLying: cow(true),
  }
  return cache
}

/** Factory paint shades that read as real cars on Indian roads: whites, silvers, greys, a few colours. */
export const PAINTS = ['#f2f1ee', '#e9e9e7', '#b9bcbf', '#8d9195', '#4b4f54', '#1f2226', '#a32a2a', '#2f4a73', '#c9b48f', '#f4f3f0', '#d7d8d6']

/** Tail lamps glow brighter per instance: the instance colour's red channel scales the glow (0.3 cruising, 1 braking). */
function brakeLamp(night: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: '#7a0d0d', emissive: '#ff2a1a', emissiveIntensity: night ? 11 : 1.6 })
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#ifdef USE_INSTANCING_COLOR
  totalEmissiveRadiance *= vColor.r;
#endif`,
    )
  }
  m.customProgramCacheKey = () => 'brake-lamp'
  return m
}

export const TAIL_CRUISE = 0.3
/** Indicator glow when off: a dim amber lens, not black. */
export const BLINK_OFF = 0.05

/** Amber indicators and hazard lights: lit per instance (instance colour red channel, 0 to 1). */
function amberLamp(night: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: '#6b4308', emissive: '#ffa21c', emissiveIntensity: night ? 9 : 4.6 })
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#ifdef USE_INSTANCING_COLOR
  totalEmissiveRadiance *= vColor.r;
#endif`,
    )
  }
  m.customProgramCacheKey = () => 'amber-lamp'
  return m
}

export function makeMaterials(night: boolean): Record<PartKind, THREE.Material> {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#0e1418', metalness: 0.9, roughness: 0.06, clearcoat: 1 }),
    tyre: new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.9 }),
    rim: new THREE.MeshStandardMaterial({ color: '#b8bcc0', metalness: 1, roughness: 0.3 }),
    head: new THREE.MeshStandardMaterial({ color: '#f7f4ea', emissive: '#fff6df', emissiveIntensity: night ? 6 : 0.4 }),
    tail: brakeLamp(night),
    trim: new THREE.MeshStandardMaterial({ color: '#1b1d1f', roughness: 0.6, metalness: 0.2 }),
    accent: new THREE.MeshStandardMaterial({ color: '#f2c21b', roughness: 0.5, emissive: '#ffb84d', emissiveIntensity: night ? 0.6 : 0 }),
    rider: new THREE.MeshStandardMaterial({ color: '#3b4046', roughness: 0.85 }),
    hide: new THREE.MeshStandardMaterial({ color: night ? '#9a968e' : '#ffffff', roughness: 0.9 }),
    blinkL: amberLamp(night),
    blinkR: amberLamp(night),
  }
}
