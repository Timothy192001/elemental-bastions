// The hero's walk and run in the running game (`npm run dev` first, freshly started: an edit while it runs leaves the page
// with two copies of the plugin). PASS / FAIL.
// How deep hands and forearms are in the drawn robe or body (skinned vertices against the drawn triangles, by winding
// number) while the hero walks, runs, turns and stops: with the feature, and the same again without it.
//   PART=city   the walkable city;  PART=arena   the player in a Duel, whose own body is found among two
// env: PORT (47321), FACTION (stone), OUT=<folder> (side views of the feature)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
const ELEMENT = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
/** a sleeve may touch the robe by this much (mm); the hem of Gale's wide open one hangs against it, arm or no arm */
const TOUCH = faction === 'gale' ? 12 : 3
let bad = 0
const say = (who, what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', who, what, more) }

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 420 }, serviceWorkers: 'block', reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off/.test(m.text())) page.errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'duel', duel: { foe: f === 'flame' ? 'water' : 'fire', rounds: 3, standoff: false, dojo: null } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  // the body the feature is on, and a switch
  await page.evaluate(async () => {
    const plugin = (await import('/src/features/hero-locomotion-polish/register.ts')).default
    const { MotionDrive } = await import('/src/game/motion-drive.ts')
    const { LocomotionLayer } = await import('/src/features/hero-locomotion-polish/layer.ts')
    const lp = (window.lp = { drive: null, found: new Set(), on: true })
    const { update } = MotionDrive.prototype
    MotionDrive.prototype.update = function (dt, s) {
      update.call(this, dt, s)
      if (plugin.layerOf(this)) lp.found.add((lp.drive = this))
    }
    const layer = LocomotionLayer.prototype.update
    LocomotionLayer.prototype.update = function (...a) { return lp.on && layer.apply(this, a) }
  })
  return page
}

/** In the page: how deep hands and forearms are in the rest of the drawn body (mm, how many points). */
const probe = () => {
  const { root } = window.lp.drive.body
  root.updateWorldMatrix(true, true)
  const V = root.position.constructor
  const tris = { body: [], l: [], r: [] }
  const probes = { l: [], r: [] }
  const v = new V()
  root.traverse((m) => {
    if (!m.isSkinnedMesh || !m.visible || /shadow/i.test(m.name)) return
    const { skinIndex: si, skinWeight: sw, position } = m.geometry.attributes
    const n = position.count
    const kind = m.skeleton.bones.map((b) => {
      const arm = /^(lowerarm|hand|thumb|index|middle|ring|pinky).*_([lr])$/.exec(b.name)
      if (arm) return arm[2]
      return /^(clavicle|upperarm|sleeve|cuff)/.test(b.name) ? 'x' : 'body'
    })
    const at = new Float32Array(n * 3)
    const of = new Array(n)
    const index = m.geometry.index
    const count = index ? index.count : n
    const seen = new Uint8Array(n)
    for (let c = 0; c < count; c++) {
      const i = index ? index.getX(c) : c
      if (seen[i]) continue
      seen[i] = 1
      m.getVertexPosition(i, v)
      v.applyMatrix4(m.matrixWorld).toArray(at, i * 3)
      let most = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, most)) most = k
      of[i] = kind[si.getComponent(i, most)]
      if ((of[i] === 'l' || of[i] === 'r') && sw.getComponent(i, most) > 0.6) probes[of[i]].push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])
    }
    for (let c = 0; c + 2 < count; c += 3) {
      const t = [0, 1, 2].map((k) => (index ? index.getX(c + k) : c + k))
      const o = of[t[0]]
      if (o === 'x' || of[t[1]] !== o || of[t[2]] !== o) continue
      for (const i of t) tris[o].push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])
    }
  })
  const deep = (points, T) => {
    let worst = 0
    let inside = 0
    const want = 170
    const step = Math.max(1, Math.floor(points.length / 3 / want))
    for (let p = 0; p < points.length / 3; p += step) {
      const [x, y, z] = [points[p * 3], points[p * 3 + 1], points[p * 3 + 2]]
      let w = 0
      let near = 1e9
      // (nothing of a body is deeper inside it than this: whoever is farther from its skin is outside)
      for (let i = 0; i < T.length; i += 3) near = Math.min(near, (T[i] - x) ** 2 + (T[i + 1] - y) ** 2 + (T[i + 2] - z) ** 2)
      near = Math.sqrt(near)
      if (near > 0.14) continue
      for (let i = 0; i < T.length; i += 9) {
        const ax = T[i] - x, ay = T[i + 1] - y, az = T[i + 2] - z
        const bx = T[i + 3] - x, by = T[i + 4] - y, bz = T[i + 5] - z
        const cx = T[i + 6] - x, cy = T[i + 7] - y, cz = T[i + 8] - z
        const a = Math.sqrt(ax * ax + ay * ay + az * az), b = Math.sqrt(bx * bx + by * by + bz * bz), c = Math.sqrt(cx * cx + cy * cy + cz * cz)
        const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
        w += 2 * Math.atan2(det, a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b)
      }
      if (Math.abs(w) / (4 * Math.PI) > 0.5) {
        inside++
        worst = Math.max(worst, near)
      }
    }
    return [Math.round(worst * 1000), inside]
  }
  const T = Object.fromEntries(Object.entries(tris).map(([k, a]) => [k, new Float32Array(a)]))
  return { left: deep(probes.l, T.body), right: deep(probes.r, T.body), state: window.lp.drive.body.graph.state }
}

/** Plays the scenes `run` knows with the feature and without it, looking `N` times each. */
async function scenes(page, where, run) {
  const got = {}
  for (const on of [true, false]) {
    await page.evaluate((v) => { window.lp.on = v }, on)
    for (const [name, at] of await run(on)) (got[name] ??= [])[on ? 0 : 1] = at
  }
  const worst = (at) => Math.max(0, ...at.map((a) => Math.max(a.left[0], a.right[0])))
  for (const [name, [now, was]] of Object.entries(got)) say(`${faction} ${where}`, `${name}: arms clear of the body`, now.length > 3 && worst(now) <= TOUCH, `${worst(now)} mm; without the feature ${worst(was)} mm; ${[...new Set(now.map((a) => a.state))]}`)
  say(`${faction} ${where}`, 'only one body, the hero\'s', await page.evaluate(() => window.lp.found.size) === 1)
  say(`${faction} ${where}`, 'no errors', !page.errors.length, [...new Set(page.errors)].join('\n'))
}

async function city(browser) {
  const page = await open(browser)
  await page.evaluate(() => { window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }) })
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 100 })
  await page.evaluate(() => { window.__bastions.cityHold(true) })
  await page.waitForTimeout(500)
  await scenes(page, 'city', async () => {
    const out = []
    await page.evaluate(() => { window.__bastions.cityWarp(0, 25, 0); window.__bastions.cityRun(0.5) })
    const look = async (name, keys, n, dt) => {
      for (const k of keys) await page.keyboard.down(k)
      const at = []
      for (let i = 0; i < n; i++) {
        await page.evaluate((s) => window.__bastions.cityRun(s), dt)
        at.push(await page.evaluate(probe))
      }
      for (const k of keys) await page.keyboard.up(k)
      out.push([name, at])
    }
    await look('at ease', [], 4, 0.3)
    await look('run', ['KeyW'], 12, 0.11)
    await look('turn', ['KeyW', 'KeyD'], 8, 0.11)
    await look('sprint', ['KeyA', 'ShiftLeft'], 12, 0.09)
    await look('stop', [], 8, 0.07)
    return out
  })
  await page.context().close()
}

async function arena(browser) {
  const page = await open(browser)
  await page.waitForFunction((e) => window.__bastions.menuSide(e), ELEMENT, { polling: 200 })
  await page.click('.ebq-start')
  await page.waitForFunction(() => window.__bastions.snapshot().state === 'play' && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(() => {
    const H = window.__bastions
    H.skipIntro(); H.freezeSim(true); H.filmLook(true); H.advanceSim(0.1); H.skipIntro(); H.advanceSim(2.6); H.stillFoes(120, true)
  })
  if (env.OUT) await page.addStyleTag({ content: 'body > :not(canvas):not(:has(canvas)), #hud, #touch { visibility: hidden !important }' })
  await scenes(page, 'arena', async (on) => {
    const out = []
    const look = async (name, hold, n, dt) => {
      const at = []
      for (let i = 0; i < n; i++) {
        await page.evaluate(([h, s]) => { window.__bastions.hold(h); window.__bastions.playOut(s) }, [hold, dt])
        at.push(await page.evaluate(probe))
        if (env.OUT && on) {
          fs.mkdirSync(env.OUT, { recursive: true })
          await page.evaluate(() => {
            const H = window.__bastions
            const e = window.lp.drive.body.root.parent.matrixWorld.elements
            const a = Math.atan2(e[8], e[10]) + 0.9
            H.pinCamera([e[12] + Math.sin(a) * 2.6, e[13] + 1.2, e[14] + Math.cos(a) * 2.6], [e[12], e[13] + 0.95, e[14]])
            H.frameCost(1, false, H.filmClock())
          })
          await page.screenshot({ path: `${env.OUT}/${faction}-${name}-${i}.jpg`, type: 'jpeg', quality: 85 })
          await page.evaluate(() => window.__bastions.pinCamera(null))
        }
      }
      out.push([name, at])
    }
    await look('stand', { yaw: 0 }, 4, 0.3)
    await look('run', { forward: 1, yaw: 1.5 }, 10, 0.11)
    await look('turn', { forward: 1, yaw: 3 }, 8, 0.11)
    await look('sprint', { forward: 1, sprint: true, yaw: 4.6 }, 10, 0.09)
    await look('stop', {}, 8, 0.07)
    return out
  })
  await page.context().close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const [name, job] of Object.entries({ city, arena })) if (!env.PART || env.PART === name) await job(browser).catch((e) => say(`${faction} ${name}`, 'the run', false, e.message.slice(0, 500)))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
