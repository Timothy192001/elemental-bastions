// The micro-motion in the running game (`npm run dev` first, freshly started). PASS / FAIL.
//   PART=city  the drawn hero, standing and walking: how deep hands and forearms are in the robe (skinned vertices against
//              the drawn triangles, by winding number) with this feature and without it on the same frames, and the posture
//   PART=duel  the player's own fighter in a duel has it, and it is gone again in the menu
// env: PORT (47321), FACTION (stone), OUT=<folder> (a strip of pictures of the city's hero)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'stone'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, more) }

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 560 }, serviceWorkers: 'block', reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /micro-motion/.test(m.text())) page.errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.mm = (await import('/src/features/hero-breathing-micro-motion/register.ts')).default })
  return page
}

/** In the page: how deep hands and forearms are in the rest of the body (mm, left and right). */
const probe = () => {
  const { root } = window.mm.live.drive.body
  root.updateMatrixWorld(true)
  const v = new root.position.constructor()
  const tris = []
  const probes = { l: [], r: [] }
  root.traverse((m) => {
    if (!m.isSkinnedMesh || !m.visible) return
    const { skinIndex: si, skinWeight: sw, position } = m.geometry.attributes
    const kind = m.skeleton.bones.map((b) => /^(lowerarm|hand|thumb|index|middle|ring|pinky).*_([lr])$/.exec(b.name)?.[2] ?? (/^(clavicle|upperarm|sleeve|cuff)/.test(b.name) ? 'x' : 'body'))
    const at = new Float32Array(position.count * 3)
    const of = []
    const index = m.geometry.index
    const count = index ? index.count : position.count
    const get = (c) => (index ? index.getX(c) : c)
    for (let c = 0; c < count; c++) {
      const i = get(c)
      if (of[i]) continue
      m.getVertexPosition(i, v)
      v.applyMatrix4(m.matrixWorld).toArray(at, i * 3)
      let most = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, most)) most = k
      of[i] = kind[si.getComponent(i, most)]
      if (probes[of[i]] && sw.getComponent(i, most) > 0.6) probes[of[i]].push([at[i * 3], at[i * 3 + 1], at[i * 3 + 2]])
    }
    for (let c = 0; c + 2 < count; c += 3) {
      const t = [get(c), get(c + 1), get(c + 2)]
      if (t.every((i) => of[i] === 'body')) for (const i of t) tris.push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])
    }
  })
  const T = new Float32Array(tris)
  if (T.length < 3000 || probes.l.length < 100 || probes.r.length < 100) throw new Error(`nothing to measure: ${T.length} ${probes.l.length} ${probes.r.length}`)
  const deep = (points) => {
    let worst = 0
    const step = Math.max(1, Math.floor(points.length / 150))
    for (let p = 0; p < points.length; p += step) {
      const [x, y, z] = points[p]
      let near = 1e9
      for (let i = 0; i < T.length; i += 3) near = Math.min(near, (T[i] - x) ** 2 + (T[i + 1] - y) ** 2 + (T[i + 2] - z) ** 2)
      near = Math.sqrt(near)
      // (nothing of a body is deeper inside it than this)
      if (near > 0.14 || near < worst) continue
      let w = 0
      for (let i = 0; i < T.length; i += 9) {
        const ax = T[i] - x, ay = T[i + 1] - y, az = T[i + 2] - z
        const bx = T[i + 3] - x, by = T[i + 4] - y, bz = T[i + 5] - z
        const cx = T[i + 6] - x, cy = T[i + 7] - y, cz = T[i + 8] - z
        const a = Math.hypot(ax, ay, az), b = Math.hypot(bx, by, bz), c = Math.hypot(cx, cy, cz)
        w += 2 * Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b)
      }
      if (Math.abs(w) / (4 * Math.PI) > 0.5) worst = near
    }
    return Math.round(worst * 1000)
  }
  return [deep(probes.l), deep(probes.r)]
}

async function city(browser) {
  const page = await open(browser)
  await page.evaluate(() => { window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }) })
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.mm.live, null, { polling: 100 })
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-root > :not(canvas)')) e.style.visibility = 'hidden' })
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  await run(2)
  const seen = []
  const shots = []
  const sample = async (what) => {
    const live = await page.evaluate(probe)
    const now = await page.evaluate(() => ({ posture: window.__bastions.cityPosture(), weight: window.mm.live.motion.weight, turn: window.mm.live.gaze.turn, at: window.mm.live.gaze.at }))
    // the very same frame without us: the library's own pose
    const bare = await page.evaluate(() => { window.mm.live.dispose() }).then(() => page.evaluate(probe))
    seen.push({ what, live, bare, ...now })
  }
  for (let i = 0; i < 5; i++) {
    await run(0.8, !!env.OUT)
    if (env.OUT) {
      await page.evaluate(() => {
        const b = window.mm.live.drive.body.root.parent
        const a = b.rotation.y + 0.35
        const { x, y, z } = b.position
        window.__bastions.cityView([x + Math.sin(a) * 1.9, y + 1.45, z + Math.cos(a) * 1.9], [x, y + 1, z])
      })
      await run(1 / 30, true)
      shots.push((await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64'))
    }
    await sample('standing')
  }
  await page.keyboard.down('w')
  for (let i = 0; i < 4; i++) {
    await run(0.37)
    await sample('walking')
  }
  await page.keyboard.up('w')
  // beside somebody of the town, who is looked at
  await run(1)
  const met = await page.evaluate(() => {
    let top = window.mm.live.drive.body.root
    while (top.parent) top = top.parent
    let at = null
    top.traverse((o) => { if (!at && /^citizens-(merchant|smith|guard|recruit|villager)$/.test(o.name) && o.count && o.instanceMatrix.array[13] < 0.5) at = [o.instanceMatrix.array[12], o.instanceMatrix.array[14]] })
    if (at) window.__bastions.cityWarp(at[0] - 1.4, at[1] - 1.4, 0)
    return at
  })
  let turned = 0
  for (let i = 0; i < 24 && met; i++) {
    await run(0.4)
    const g = await page.evaluate(() => ({ at: window.mm.live.gaze.at, turn: window.mm.live.gaze.turn * 57.3 }))
    if (g.at === 'person') turned = Math.max(turned, Math.abs(g.turn))
    if (turned > 12) break
  }
  say('looks at somebody who stands near', turned > 12, `${turned.toFixed(0)} degrees`)
  await sample('looking')
  const list = seen.map((s) => `${s.what} ${s.live} / ${s.bare}`).join(' | ')
  say('arms no deeper in the robe than without it (mm, with / without)', seen.every((s) => s.live.every((d, i) => d <= Math.max(12, s.bare[i] + 2))), list)
  say('standing: upright, boots on the ground', seen.filter((s) => s.what === 'standing').every((s) => Math.abs(s.posture.lean) < 6 && Math.abs(s.posture.side) < 3 && s.posture.sole.every((h) => Math.abs(h) < 0.012)), seen.map((s) => `${s.posture.lean.toFixed(1)} ${s.posture.side.toFixed(1)} ${s.posture.sole.map((h) => Math.round(h * 1000))}`).join(' | '))
  say('it is on', seen.every((s) => s.weight > 0.9), seen.map((s) => `${s.at ?? '-'} ${(s.turn * 57.3).toFixed(0)}`).join(' | '))
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    const sheet = await page.context().newPage()
    await sheet.setViewportSize({ width: 1050, height: 280 })
    await sheet.setContent(`<body style="margin:0;display:flex">${shots.map((s) => `<img width=210 height=280 src="data:image/jpeg;base64,${s}">`).join('')}`)
    await sheet.screenshot({ path: path.join(env.OUT, `${faction}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => !window.mm.live, null, { polling: 100 })
  say('no errors', !page.errors.length, [...new Set(page.errors)].join('\n'))
}

async function duel(browser) {
  const page = await open(browser)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/?qa=1`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.mm = (await import('/src/features/hero-breathing-micro-motion/register.ts')).default })
  await page.locator('.ebqa button', { hasText: /duel/i }).first().click()
  await page.waitForFunction(() => window.mm.live?.motion.weight > 0.9, null, { polling: 200 })
  const at = await page.evaluate(() => {
    const p = window.__bastions.snapshot().player
    const e = window.mm.live.drive.body.root.matrixWorld.elements
    return { off: Math.hypot(p.x - e[12], p.z - e[14]), state: window.mm.live.drive.body.graph.state }
  })
  say('duel: on the player’s own fighter', at.off < 0.6, JSON.stringify(at))
  say('duel: no errors', !page.errors.length, [...new Set(page.errors)].join('\n'))
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const [name, job] of [['city', city], ['duel', duel]]) if (!env.PART || env.PART === name) await job(browser).catch((e) => say(`${name}: the run`, false, e.message.slice(0, 500)))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
