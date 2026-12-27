// How the hero walks in the walkable city (npm run dev first): trunk, arms and soles, measured on the drawn body over
// standing, walking (a gentle stick, 1.2 m/s), jogging (Shift and part of the stick, 3.9 m/s), sprinting and stopping. PASS / FAIL.
// (the arms are walk.ts's: elbows about 70-85 degrees at a jog, 85-95 at a sprint)
// env: PORT (47321), FACTIONS (stone,tide,flame,gale), OUT=<folder> (side views), RAW=1 (every sample)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const r1 = (x) => Math.round(x * 10) / 10

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const faction of (env.FACTIONS || 'stone,tide,flame,gale').split(',')) {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
    page.setDefaultTimeout(240000)
    page.on('pageerror', (e) => say('no errors', false, e.message))
    await page.addInitScript((f) => {
      window.__stick = 0
      const button = { pressed: false, touched: false, value: 0 }
      navigator.getGamepads = () => (window.__stick ? [{ connected: true, id: 'check', index: 0, mapping: 'standard', timestamp: 0, axes: [0, -window.__stick, 0, 0], buttons: Array(17).fill(button) }] : [])
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
      localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    }, faction)
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.cityHold(true) })
    await page.waitForTimeout(700)

    /** keys held for a while: a sample a tick (1/30 s); the first `skip` seconds are not kept */
    const run = async (name, keys, seconds, skip, from) => {
      if (from) await page.evaluate((a) => window.__bastions.cityWarp(...a), from)
      for (const k of keys) await page.keyboard.down(k)
      const got = await page.evaluate(([n, s]) => {
        const out = []
        for (let i = 0; i < n; i++) {
          window.__bastions.cityRun(1 / 30 - 1e-6)
          const p = window.__bastions.cityPosture()
          if (!p) return null
          p.at = window.__bastions.cityInfo().at
          if (i >= s) out.push(p)
        }
        return out
      }, [Math.round(seconds * 30), Math.round(skip * 30)])
      if (env.OUT) {
        fs.mkdirSync(env.OUT, { recursive: true })
        for (let i = 0; i < 4; i++) {
          await page.evaluate(() => {
            const b = window.__bastions
            b.cityRun(0.13 - 1e-6)
            const { x, y, z, yaw } = b.cityInfo().at
            b.cityView([x + Math.cos(yaw) * 3.1, y + 1, z - Math.sin(yaw) * 3.1], [x, y + 0.9, z])
            b.cityRun(1e-3, true)
          })
          await page.screenshot({ path: `${env.OUT}/${faction}-${name}-${i}.jpg`, type: 'jpeg', quality: 85 })
        }
        await page.evaluate(() => window.__bastions.cityView(null))
      }
      for (const k of keys) await page.keyboard.up(k)
      const all = (f) => got.flatMap(f)
      const span = (a) => [r1(Math.min(...a)), r1(Math.max(...a))]
      const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
      const o = {
        lean: r1(mean(all((p) => p.lean))), leans: span(all((p) => p.lean)), elbow: r1(mean(all((p) => p.elbow))), elbows: span(all((p) => p.elbow)),
        swing: span(all((p) => p.swing)), out: span(all((p) => p.out)), hand: span(all((p) => p.hand.map((x) => x * 100))),
        // (cm: the lower boot over the floor)
        stand: span(got.map((p) => Math.min(...p.sole) * 100)), y: r1(got[got.length - 1].at.y * 100),
        // the quickest a joint goes from one tick to the next (degrees)
        jolt: r1(Math.max(...got.slice(1).flatMap((p, i) => ['elbow', 'swing', 'out'].flatMap((k) => p[k].map((x, s) => Math.abs(x - got[i][k][s])))))),
        // each arm goes with the other side's leg (-1 .. 1)
        cross: r1(mean([0, 1].map((s) => {
          const a = got.map((p) => p.swing[s]); const b = got.map((p) => p.thigh[1 - s]); const ma = mean(a); const mb = mean(b)
          return mean(a.map((x, i) => (x - ma) * (b[i] - mb))) / (Math.sqrt(mean(a.map((x) => (x - ma) ** 2)) * mean(b.map((x) => (x - mb) ** 2))) || 1)
        }))),
      }
      console.log(faction, name, JSON.stringify(o))
      if (env.RAW) for (const p of got) console.log(JSON.stringify(p, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)))
      return o
    }
    const SPOT = [0, 25, 0]
    /** lean on average and at most, elbows, furthest arm behind and ahead (degrees); how low a boot may come (cm) */
    const check = (name, o, lean, most, elbow, arm) => {
      const is = (what, ok, x) => say(`${faction} ${name}: ${what}`, ok, JSON.stringify(x))
      is('upright', o.lean >= lean[0] && o.lean <= lean[1] && o.leans[0] > -3 && o.leans[1] <= most, [o.lean, o.leans])
      is('elbows', o.elbows[0] >= elbow[0] && o.elbows[1] <= elbow[1], o.elbows)
      is('arms beside the body', o.swing[0] >= arm[0] && o.swing[1] <= arm[1] && o.out[0] >= 3 && o.out[1] <= 18, [o.swing, o.out])
      is('soles on the floor', o.stand[0] >= (name === 'stop' ? -1.5 : -1) && (name !== 'idle' || o.stand[1] <= 1), o.stand)
      is('no snap', o.jolt < 22, o.jolt)
      if (name !== 'idle' && name !== 'stop') is('arms against the legs', o.cross > 0.7, o.cross)
    }
    check('idle', await run('idle', [], 9, 1, [0, 17, Math.PI]), [-1, 2], 3, [14, 36], [-12, 8])
    await page.evaluate(() => { window.__stick = 0.77 })
    check('walk', await run('walk', [], 5, 1.5, SPOT), [1, 4], 5, [22, 52], [-40, 22])
    await page.evaluate(() => { window.__stick = 0.778 })
    check('run', await run('run', ['ShiftLeft'], 4, 1.5, SPOT), [2, 6], 7, [68, 87], [-56, 26])
    await page.evaluate(() => { window.__stick = 0 })
    check('sprint', await run('sprint', ['ShiftLeft', 'KeyW'], 4, 1.5, SPOT), [4, 8], 8, [80, 100], [-56, 36])
    check('stop', await run('stop', [], 1.5, 0), [-1, 5], 8, [14, 100], [-56, 36])
    await page.close()
  }
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
