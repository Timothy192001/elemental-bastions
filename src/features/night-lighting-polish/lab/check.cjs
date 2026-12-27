// The evening in the running game (a fresh `npm run dev`: after an edit the page has two copies of a plugin). PASS / FAIL.
// node src/features/night-lighting-polish/lab/check.cjs
// env: PORT (47321), WHERE=siege|base, FACTION (stone: whose base it is), QUALITY (medium), PORTRAIT=1 (390x844 instead of
// 844x390), TOUCH=1 (a phone), OUT=<folder> (pictures), VIEWS=play,wall,... (which), HOURS=0,90,170 (seconds of evening), REMATCH=1 (and a
// second siege after it)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, WHERE = 'siege', FACTION: faction = 'stone', QUALITY: quality = 'medium', PORTRAIT, TOUCH, OUT, VIEWS = 'play', HOURS = '0,60,90,118,170', REMATCH } = process.env
const POINTS = {
  field: [[0, 6, -120], [0, 5, -43]], wall: [[14, 3, -62], [-4, 5, -43]], yard: [[8, 5, -12], [0, 5, 30]], back: [[0, 5, -60], [6, 4, -140]],
  gate: [[2, 2.4, -26], [-3, 4, -44]], lane: [[3, 2.6, -96], [-14, 3, -60]], side: [[10, 3, 4], [-37, 3, -8]],
}
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }, serviceWorkers: 'block', hasTouch: !!TOUCH, isMobile: !!TOUCH })
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load/.test(m.text())) || /siege night|base night/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  const frames = (n) => page.evaluate((k) => new Promise((go) => { const one = () => (k-- > 0 ? requestAnimationFrame(one) : go()); one() }), n)
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${WHERE}-${faction}-${PORTRAIT ? 'upright' : 'sideways'}-${name}.jpg`), type: 'jpeg', quality: 86 })
  }
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.night = (await import('/src/features/night-lighting-polish/register.ts')).default })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /night|fly|torch/i.test(b.id + b.className)).length)

  if (WHERE === 'base') {
    await page.evaluate(([f, q]) => window.__bastions.openCity(f, { quality: q, time: 'midday' }), [faction, quality])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityWarp(0, 26, 0) })
    const pass = (s, hour) => page.evaluate(async ([t, h]) => {
      const b = window.__bastions
      if (h) b.cityTime(h)
      b.cityRun(t, true)
      await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))
      const { calls, programs, time } = b.cityInfo()
      const n = window.night.base
      return { time, calls, programs, flies: n.flies.mesh.visible, show: n.flies.u.uShow.value, rim: n.power.bag.intensity, theirs: n.power.base }
    }, [s, hour])
    const day = await pass(0.2, 'midday')
    say('by day nothing of it is there', !day.flies && day.rim === day.theirs, JSON.stringify(day))
    await pass(8, 'night')
    const night = await pass(4)
    say('by night there are fireflies and a cool moon from all round', night.flies && night.show > 0.5 && night.rim > night.theirs, JSON.stringify(night))
    const hide = (on) => page.evaluate((v) => { const n = window.night.base; n.flies.mesh.material.visible = v; n.asked.say = v ? () => n.wear() : () => { n.color.back(); n.power.back() } }, on)
    for (const [name, x, z, yaw] of [['yard', 0, 26, 0], ['green', 18, 14, 2.4], ['gate', -10, -6, 3.4]]) {
      if (!OUT) break
      await page.evaluate(([a, b, c]) => window.__bastions.cityWarp(a, b, c), [x, z, yaw])
      await pass(1.5)
      await shot(`${name}-with`)
      await hide(false)
      await pass(0.02)
      await shot(`${name}-without`)
      await hide(true)
    }
    await page.evaluate(() => window.__bastions.cityDefend(true))
    const wall = await pass(0.2)
    say('no fireflies on the walls', !wall.flies)
    await page.evaluate(() => { window.__bastions.cityDefend(false); window.__bastions.closeCity() })
    await page.waitForFunction(() => window.night.base === null, null, { polling: 100, timeout: 20000 }).catch(() => {})
    say('nothing is left after leaving', await page.evaluate(() => window.night.base === null))
  } else {
    const attacker = faction === 'flame' ? 'stone' : 'flame'
    const start = async () => {
      await page.evaluate(() => { window.was = window.night.siege })
      await page.evaluate(([a, d]) => void window.__bastions.startSiege('attacker', a, d), [attacker, faction])
      await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up && window.night.siege && window.night.siege !== window.was, null, { polling: 250 })
      await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
      await page.evaluate(() => window.__bastions.freezeSim(true))
    }
    const at = async (seconds) => {
      await page.evaluate((s) => window.night.siege.set(s), seconds)
      await frames(3)
      return page.evaluate(() => ({ ...window.night.siege.info(), calls: window.__bastions.drawInfo().calls, programs: window.__bastions.programList().length }))
    }
    // what the match's light is without this
    const own = () => page.evaluate(() => {
      const d = window.night.siege.dusk
      return [d.sunPower, d.fill, d.env, d.exposure, d.eye, d.blade, d.dome.disc, d.dome.clouds].map((n) => +n.base.toFixed(4)).concat([d.sky, d.fog, d.dome.sun].flatMap((n) => [...n.base].map((v) => +v.toFixed(4))))
    })
    await start()
    const first = await at(0)
    say('it opens in its own sunset, with no torch lit', first.hour < 0.05 && first.burning === 0 && !first.moon, JSON.stringify(first))
    const before = await own()
    // (what a view shows for the first time brings its own shaders, whatever the hour)
    const look = async (v) => {
      await page.evaluate(([p, hush]) => { document.body.classList.toggle('hush', hush); if (p) window.__bastions.pinCamera(p[0], p[1]); else window.__bastions.pinCamera(null) }, [POINTS[v] ?? null, v !== 'play'])
      await frames(5)
    }
    for (const v of VIEWS.split(',')) await look(v)
    const calm = await at(0)
    if (OUT) await page.addStyleTag({ content: '.hush > *:not(canvas):not(#game) { opacity: 0 !important }' })
    let most = calm
    for (const s of HOURS.split(',').map(Number)) {
      const now = await at(s)
      console.log(' ', s, 's', JSON.stringify(now))
      if (now.programs > most.programs) most = now
      for (const v of OUT ? VIEWS.split(',') : []) {
        await look(v)
        await shot(`${v}-${s}`)
      }
    }
    const night = await at(170)
    say('and ends under the moon, by torchlight', night.moon && night.burning === night.lamps - night.gone && night.lights > 0, JSON.stringify(night))
    say('no shader is made while it grows dark', most.programs === calm.programs, `${calm.programs} -> ${most.programs}`)
    say('the match\'s own numbers are remembered', JSON.stringify(await own()) === JSON.stringify(before), JSON.stringify(before))
    say('no button is put on the page', (await buttons()) === 0)
    if (!REMATCH) return done()
    await page.evaluate(() => window.__bastions.freezeSim(false))
    const old = night.seconds
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await page.waitForFunction(() => window.night.siege === null, null, { polling: 100, timeout: 20000 }).catch(() => {})
    say('nothing is left at the menu', await page.evaluate(() => window.night.siege === null))
    await start()
    const again = await page.evaluate(() => ({ ...window.night.siege.info() }))
    say('a rematch opens at sunset again', again.hour < 0.3, `${old} -> ${again.seconds.toFixed(1)}`)
    const twice = await at(0)
    say('in the same light', JSON.stringify(await own()) === JSON.stringify(before), `${twice.programs} programs`)
  }
  await done()

  async function done() {
    say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
    await browser.close()
    process.exit(bad ? 1 : 0)
  }
})().catch((e) => { console.error(e); process.exit(1) })
