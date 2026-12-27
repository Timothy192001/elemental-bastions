import assert from 'node:assert/strict'
import { SUN_SHADOW, softenShadows, blobLook, shadowCentre, snapToTexel, sunAxes } from './sun-shadow.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e
const norm = (x: number, y: number, z: number) => {
  const l = Math.hypot(x, y, z)
  return { x: x / l, y: y / l, z: z / l }
}
const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z

// the box sits ahead of the player along the camera's view (yaw 0 faces +z)
{
  const c = shadowCentre(10, 20, 0)
  assert.ok(near(c.x, 10) && near(c.z, 20 + SUN_SHADOW.ahead))
  const s = shadowCentre(0, 0, Math.PI / 2, 5)
  assert.ok(near(s.x, 5) && near(s.z, 0))
}

// a smaller box than before (42), so the same map is sharper near the player
assert.ok(SUN_SHADOW.span < 42 && SUN_SHADOW.spanPhone <= SUN_SHADOW.span)
// the box still reaches past the player's back and well ahead
assert.ok(SUN_SHADOW.span - SUN_SHADOW.ahead >= 15, 'shadows behind the player')
assert.ok(SUN_SHADOW.span + SUN_SHADOW.ahead >= 40, 'shadows ahead of the player')

// the sun's axes are at right angles to it and to each other, for low and high suns
for (const dir of [norm(0.8, 0.3, 0.5), norm(-0.3, 0.15, -0.9), norm(0, 1, 0), norm(0.2, 0.97, 0)]) {
  const { right, up } = sunAxes(dir)
  assert.ok(near(dot(right, dir), 0) && near(dot(up, dir), 0) && near(dot(right, up), 0))
  assert.ok(near(Math.hypot(right.x, right.y, right.z), 1) && near(Math.hypot(up.x, up.y, up.z), 1))
}

// snapping: the point lands on whole texels across the map, moves at most a texel's diagonal / 2,
// and two points one texel apart stay one texel apart (no crawling while running)
{
  const dir = norm(0.84, 0.29, 0.45)
  const span = 32
  const size = 2048
  const texel = (2 * span) / size
  const { right, up } = sunAxes(dir)
  let worst = 0
  for (let i = 0; i < 200; i++) {
    const p = { x: i * 0.37 - 30, y: Math.sin(i) * 4, z: i * 0.21 - 12 }
    const s = snapToTexel(p, dir, span, size)
    const r = dot(s, right) / texel
    const u = dot(s, up) / texel
    assert.ok(near(r, Math.round(r), 1e-6) && near(u, Math.round(u), 1e-6), 'on a whole texel')
    worst = Math.max(worst, Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z))
    // moving only along the sun's direction changes nothing
    const q = { x: p.x + dir.x * 7, y: p.y + dir.y * 7, z: p.z + dir.z * 7 }
    const sq = snapToTexel(q, dir, span, size)
    assert.ok(near(dot(sq, right), dot(s, right), 1e-6) && near(dot(sq, up), dot(s, up), 1e-6))
  }
  assert.ok(worst <= (texel * Math.SQRT2) / 2 + 1e-9, 'moves under a texel')
}

// blob shadows: full under a standing fighter, bigger for bigger fighters, fading away in the air
{
  const stand = blobLook(1, 0)
  assert.ok(near(stand.alpha, SUN_SHADOW.blob.alpha) && near(stand.radius, SUN_SHADOW.blob.radius))
  assert.ok(blobLook(1.5, 0).radius > stand.radius)
  const jump = blobLook(1, 1.5)
  assert.ok(jump.alpha < stand.alpha && jump.alpha > 0 && jump.radius > stand.radius)
  assert.equal(blobLook(1, SUN_SHADOW.blob.fadeHeight + 1).alpha, 0)
  assert.equal(blobLook(1, -0.2).alpha, stand.alpha)
}

console.log('sun-shadow tests passed')

// Step 16.2: the contact shadow (real shadows on) is smaller and fainter than Low's blob, and gone sooner in the air
{
  const blob = blobLook(1, 0)
  const contact = blobLook(1, 0, true)
  if (!(contact.radius < blob.radius && contact.alpha < blob.alpha && contact.alpha > 0.15)) throw new Error('contact shadow size')
  if (blobLook(1, 1.5, true).alpha !== 0) throw new Error('contact shadow gone in the air')
  console.log('contact shadow tests passed')
}

// the shadow code: three.js's own pieces still have the lines that are changed (a new three.js that has not would only
// lose the change, in silence), the box fades at its edge, and only the sun's shadows are moved
{
  const url = (name: string): string => new URL(`../../node_modules/three/src/renderers/shaders/ShaderChunk/${name}.glsl.js`, import.meta.url).href
  const vertex = ((await import(url('shadowmap_vertex'))) as { default: string }).default
  const fragment = ((await import(url('shadowmap_pars_fragment'))) as { default: string }).default
  const now = softenShadows(vertex, fragment)
  assert.ok(now.vertex !== vertex && now.fragment !== fragment, 'both pieces change')
  assert.equal(now.fragment.split('ebEdge.x').length, 2, 'once, in the sun shadow')
  assert.ok(now.fragment.indexOf('ebEdge') < now.fragment.indexOf('return mix( 1.0, shadow, shadowIntensity )'))
  assert.equal(now.vertex.split('ebFace = dot(').length, 2)
  const same = softenShadows('a', 'b')
  assert.ok(same.vertex === 'a' && same.fragment === 'b', 'an unknown three.js is left alone')
}
