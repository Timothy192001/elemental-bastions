// Pictures of the golden hour, with it and without it, in a match and in the walkable base. Runs against a dev server
// (it imports the plugin's module to take it off for the second picture):
//   npx vite --port 47391 --strictPort &
//   URL=http://127.0.0.1:47391/ OUT=/tmp/golden node src/features/astra-golden-hour-cinematic-lighting/lab/shots.cjs
// env: MODE (siege) MAP (bastions) EL (earth) SIZE (844x390) QUALITY (medium) CITY=stone (also the base) CHROME_PATH
// (playwright, or playwright-core with CHROME_PATH)
const { chromium } = (() => { try { return require('playwright') } catch { return require('playwright-core') } })()
const fs = require('fs')
const path = require('path')

const env = process.env
const url = env.URL || 'http://127.0.0.1:47391/'
const out = env.OUT || '/tmp/golden'
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const mode = env.MODE || 'siege'
const map = env.MAP || 'bastions'
const el = env.EL || 'earth'

;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({
    executablePath: env.CHROME_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' })
  page.setDefaultTimeout(600000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load|404/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([q, f]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [env.QUALITY || 'medium', env.CITY || 'stone'])
  await page.goto(url)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 500 })
  await page.evaluate(async () => { window.gh = (await import('/src/features/astra-golden-hour-cinematic-lighting/register.ts')).golden })
  const frames = (n) => page.evaluate((k) => new Promise((go) => { const f = () => (--k > 0 ? requestAnimationFrame(f) : go()); requestAnimationFrame(f) }), n)
  const shot = async (name) => {
    await frames(3)
    const file = path.join(out, `${name}.jpg`)
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 })
    console.log('wrote', file)
  }
  const hide = () => page.addStyleTag({ content: '#hud, #touch, .ebqa, [class^="ebgd-"], #ebx-brief, #btn-pause, #btn-help, .ebs-gear, #btn-settings { visibility: hidden !important }' })

  // ---- a match in the game's own late-afternoon gold
  await page.evaluate(([m, mp, e]) => {
    void window.__bastions.startMode(e, { mode: m, map: mp, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false })
  }, [mode, map, el])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 500 })
  await page.evaluate(([x, z]) => { const b = window.__bastions; b.skipIntro(); b.stillFoes(999); b.timeOfDay('gold'); b.warp(x, z); b.advanceSim(1) }, (env.AT || '30,12').split(',').map(Number))
  await hide()
  await frames(4)
  const me = await page.evaluate(() => {
    const s = window.__bastions.snapshot()
    const m = window.gh.match
    return { player: s.player, share: m && m.share, look: window.__bastions.lookInfo().sunDir }
  })
  console.log('match', JSON.stringify(me))
  const p = me.player
  // the sun's bearing on the ground (where shadows run from), to frame them: across them, and into the sun
  const [sx, , sz] = me.look
  const sl = Math.sqrt(sx * sx + sz * sz)
  const ux = sx / sl
  const uz = sz / sl
  const views = {
    play: null,
    across: [[p.x - uz * 8, 2.4, p.z + ux * 8], [p.x - ux * 1.5, 0.6, p.z - uz * 1.5]],
    into: [[p.x - ux * 7, 1.5, p.z - uz * 7], [p.x + ux * 2, 1.7, p.z + uz * 2]],
    away: [[p.x + ux * 6, 2.6, p.z + uz * 6], [p.x - ux * 3, 0.4, p.z - uz * 3]],
  }
  for (const [name, v] of Object.entries(views)) {
    await page.evaluate((view) => window.__bastions.pinCamera(view ? view[0] : null, view ? view[1] : undefined), v)
    await shot(`${mode}-${name}-golden`)
    const info = await page.evaluate(() => ({ share: window.gh.match.share, dropped: window.gh.match.dropped, draws: window.gh.match.draws }))
    console.log(name, JSON.stringify(info))
  }
  await page.evaluate(() => window.gh.match.dispose())
  for (const [name, v] of Object.entries(views)) {
    await page.evaluate((view) => window.__bastions.pinCamera(view ? view[0] : null, view ? view[1] : undefined), v)
    await shot(`${mode}-${name}-without`)
  }

  // ---- the walkable base at its golden hour
  if (env.CITY) {
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await frames(5)
    await page.evaluate((f) => window.__bastions.openCity(f, { quality: 'medium', time: 'goldenHour' }), env.CITY)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 500 })
    // (not held: a held city is not drawn again, and both pictures would be the same frame)
    await page.evaluate(() => { window.__bastions.cityWarp(0, 26, 0); window.__bastions.cityTime('goldenHour') })
    await frames(10)
    await shot(`city-golden`)
    console.log('city', JSON.stringify(await page.evaluate(() => window.gh.cities.map((c) => c.share))))
    await page.evaluate(() => { for (const c of window.gh.cities) c.dispose() })
    await shot(`city-without`)
  }
  console.log(errors.length ? `errors:\n${errors.join('\n')}` : 'no page errors')
  await browser.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
