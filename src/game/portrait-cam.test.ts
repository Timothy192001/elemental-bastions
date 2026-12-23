// Tests for portrait-cam.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { PORTRAIT, centreAim, portraitShare } from './portrait-cam.ts'

// only an upright picture: phones on their side, tablets on their side and desktops are left alone
for (const [w, h] of [[844, 390], [1280, 800], [1024, 768], [1920, 1080], [600, 600]]) assert.equal(portraitShare(w / h), 0, `${w}x${h}`)
for (const [w, h] of [[390, 844], [360, 640], [430, 932], [768, 1024]]) assert.equal(portraitShare(w / h), 1, `${w}x${h}`)
assert.ok(portraitShare(0.87) > 0 && portraitShare(0.87) < 1, 'no jump in between')

/** where p stands in the picture: across and up, each -1..1 (the camera at `cam` looks at `aim`) */
function onPage(cam: number[], aim: number[], p: number[], fov: number, aspect: number): [number, number] {
  const f = [aim[0] - cam[0], aim[1] - cam[1], aim[2] - cam[2]]
  const fl = Math.hypot(...f)
  for (let i = 0; i < 3; i++) f[i] /= fl
  const rl = Math.hypot(f[0], f[2])
  const r = [-f[2] / rl, 0, f[0] / rl]
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
  const d = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]]
  const dot = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]
  const t = Math.tan((fov * Math.PI) / 360)
  return [dot(r) / dot(f) / t / aspect, dot(u) / dot(f) / t]
}

// wherever the aim was (a foe to the side, a run's look-ahead, a jump, a lagging camera), the player is on the middle line
const aspect = 390 / 844
for (let i = 0; i < 400; i++) {
  const r = (n: number) => Math.sin(i * 12.9898 + n * 78.233) // -1..1, the same every run
  const p = [r(1) * 50, 4 + r(2) * 3, r(3) * 50]
  const a = r(4) * Math.PI
  const cam = [p[0] - Math.sin(a) * (5 + r(5) * 2) + r(6), p[1] + 1.5 + r(7) * 1.5, p[2] - Math.cos(a) * (5 + r(5) * 2) + r(8)]
  const aim = [p[0] + r(9) * 2.5, p[1] + r(10) * 1.5, p[2] + r(11) * 2.5]
  const at = { x: aim[0], y: aim[1], z: aim[2] }
  centreAim({ x: cam[0], y: cam[1], z: cam[2] }, at, { x: p[0], y: p[1], z: p[2] }, 66, 1)
  const [x, y] = onPage(cam, [at.x, at.y, at.z], p, 66, aspect)
  assert.ok(Math.abs(x) < 1e-6, `on the middle line (${x})`)
  assert.ok(y > PORTRAIT.low - 1e-6 && y < PORTRAIT.high + 1e-6, `above the buttons, not at the top (${y})`)
  // a wide picture: not a hair's breadth
  const same = { x: aim[0], y: aim[1], z: aim[2] }
  centreAim({ x: cam[0], y: cam[1], z: cam[2] }, same, { x: p[0], y: p[1], z: p[2] }, 58, 0)
  assert.deepEqual([same.x, same.y, same.z], aim)
}
// straight over the player's head nothing is divided by nothing
const top = { x: 0, y: 1, z: 0.8 }
centreAim({ x: 0, y: 3, z: 0 }, top, { x: 0, y: 1, z: 0 }, 66, 1)
assert.ok(Number.isFinite(top.x + top.y + top.z))

console.log('portrait-cam tests passed')
