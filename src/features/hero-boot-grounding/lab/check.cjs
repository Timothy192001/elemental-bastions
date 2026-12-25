// The boots in the running city (npm run dev first): measured while the hero stands, walks and runs, and pictures from
// close by. PASS / FAIL. env: PORT (47321), FACTIONS (stone), QUALITY (low), TIME (midday), OUT=<folder>
const { chromium } = require('playwright')
const env = process.env
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

async function check(browser, faction) {
  const page = await browser.newPage({ viewport: { width: 720, height: 480 } })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/boots could not|hero-boot-grounding|Shader Error|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 800)) })
  await page.addInitScript((f) => {
    window.__stick = 0
    performance.setResourceTimingBufferSize(9000)
    const button = { pressed: false, touched: false, value: 0 }
    navigator.getGamepads = () => (window.__stick ? [{ connected: true, id: 'check', index: 0, mapping: 'standard', timestamp: 0, axes: [0, -window.__stick, 0, 0], buttons: Array(17).fill(button) }] : [])
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([quality, time]) => window.__bastions.openCity(undefined, { quality, time }), [env.QUALITY || 'low', env.TIME || 'midday'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(async () => {
    window.__bastions.cityHold(true)
    // (the page's own copy: vite puts a time on the address of a file that was edited since it started)
    const own = performance.getEntriesByType('resource').find((e) => /hero-boot-grounding\/register\.ts/.test(e.name))
    window.boots = (await import(own ? own.name : '/src/features/hero-boot-grounding/register.ts')).default
  })
  await page.addStyleTag({ content: '.ebct-root > *:not(canvas) { visibility: hidden !important }' })
  /** The soles' visible edges over the floor (m), a sample a tick. */
  const run = (seconds, stick) => page.evaluate(([n, s]) => {
    window.__stick = s
    const out = []
    for (let i = 0; i < n; i++) {
      window.__bastions.cityRun(1 / 30 - 1e-6)
      const b = [...window.boots.worn.values()][0]
      if (!b) return null
      const { posed, drawn } = b.gauge()
      out.push({ posed, drawn, down: b.uniforms.uBootDown.value.toArray(), marks: b.shadows.info().shown })
    }
    window.__stick = 0
    return out
  }, [Math.round(seconds * 30), stick])
  const shot = async (name, side = 0.75, ahead = 0.85, up = 0.5) => {
    if (!env.OUT) return
    require('fs').mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(([a, b, h]) => {
      const g = window.__bastions
      const { x, y, z, yaw } = g.cityInfo().at
      const s = Math.sin(yaw), c = Math.cos(yaw)
      g.cityView([x + c * a + s * b, y + h, z - s * a + c * b], [x, y + 0.1, z])
      g.cityRun(0.001, true)
    }, [side, ahead, up])
    await page.locator('.ebct-root canvas').first().screenshot({ path: `${env.OUT}/${faction}-${name}.jpg`, type: 'jpeg', quality: 90 })
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  const mm = (x) => Math.round(x * 10000) / 10
  const still = await run(2, 0)
  say(`${faction}: the hero of the city wears them`, !!still)
  if (still) {
    const last = still.slice(30)
    say(`${faction}: standing, both soles on the paving`, last.every((p) => p.drawn.every((d) => d > 0 && d < 0.002)), `${last[0].posed.map(mm)} -> ${last[0].drawn.map(mm)} mm`)
    say(`${faction}: a mark under each boot`, last.every((p) => p.marks >= 2))
    await shot('idle')
    await shot('near', 0.42, 0.42, 0.34)
    for (const [name, stick] of [['walk', 0.48], ['run', 1]]) {
      const got = (await run(3, stick)).slice(30)
      const low = got.map((p) => Math.min(...p.drawn))
      say(`${faction} ${name}: never drawn into the paving`, got.every((p) => p.drawn.every((d, s) => d >= Math.min(0, p.posed[s]) - 1e-6)), mm(Math.min(...low)))
      say(`${faction} ${name}: only set down by millimetres`, got.every((p) => p.down.every((d) => d < 0.0095)), mm(Math.max(...got.flatMap((p) => p.down))))
      const on = got.filter((p) => Math.min(...p.posed) < 0.009)
      say(`${faction} ${name}: a sole that touches down is on it`, on.length > 0 && on.every((p) => Math.min(...p.drawn) < 0.003), `${on.length} of ${got.length} ticks`)
      await shot(name)
    }
    const before = await page.evaluate(() => window.__bastions.cityInfo().programs)
    await run(0.5, 0)
    await shot('stop')
    if (env.OUT) say(`${faction}: nothing compiled on the way`, before === (await page.evaluate(() => window.__bastions.cityInfo().programs)), before)
  }
  await page.evaluate(() => window.__bastions.closeCity())
  say(`${faction}: gone with the city`, (await page.evaluate(() => window.boots.worn.size)) === 0)
  say(`${faction}: no errors`, errors.length === 0, errors.join(' | '))
  await page.close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all((env.FACTIONS || 'stone').split(',').map((f) => check(browser, f)))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
