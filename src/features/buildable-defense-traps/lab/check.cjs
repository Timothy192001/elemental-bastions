// The outer traps in the built game (`npm run build` first): PASS / FAIL. Two stand as a raid begins, the hero builds a third
// by standing on its ground, raiders set them off, they are armed again, the page stays as it was, and nothing is left.
// env: SIZE=844x390 (or 390x844, 1280x800), FACTION (flame), QUALITY (low), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const quality = env.QUALITY || 'low'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height} ${faction}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /buildable-defense-traps|lane-traps/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(([f, q]) => { window.__bastions.openCity(f, { quality: q }) }, [faction, quality])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityDefend(true) })
  await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('buildable-defense-traps')?.visible, null, { polling: 100 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  if (await page.isVisible('.ebwp-go').catch(() => false)) await page.click('.ebwp-go')
  // (drawn only for the pictures: that is what takes the time here)
  const run = (s) => page.evaluate((s) => window.__bastions.cityRun(s, false), s)
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    // (the page's own words and buttons stay in the pictures of what a player sees, and only there)
    await page.evaluate(([from, to]) => { window.__bastions.cityView(from ?? null, to); window.__bastions.cityRun(0.02, true) }, [from, to])
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${width}x${height}-${n}.png`) })
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  /** frame, mover, sheet, gauge: how many of each; and is there a sign. */
  const parts = () => page.evaluate(() => {
    const kids = window.__bastions.cityRaid().group.getObjectByName('buildable-defense-traps').children
    return { solid: kids[0].count, moving: kids[1].count, sheet: kids[2].count, gauge: kids[3].count, sign: !!kids[4]?.visible }
  })
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  await run(0.1)
  const has = await parts()
  say('two stand, four places are marked, one sign', has.solid === 2 && has.sheet === 6 && has.gauge === 0 && has.sign, JSON.stringify(has))
  const before = await buttons()
  await shot('wall')
  await shot('lanes', [9, 6, 78], [0, 0, 91])
  await page.evaluate(() => window.__bastions.cityWarp(0, 88, 0))
  await run(0.7)
  say('somebody stands there: the gauge fills', (await parts()).gauge === 1, JSON.stringify(await parts()))
  await shot('building')
  await run(1.2)
  say('and the third stands', (await parts()).solid === 3, JSON.stringify(await parts()))
  say('no button came of it', before === await buttons())
  await page.evaluate(() => { const b = window.__bastions; b.cityWarp(9.6, 40.4, -0.18, 12); b.cityRaid().raid.sound() })
  let now = await parts()
  for (let i = 0; i < 60 && !now.gauge; i++) {
    await run(0.25)
    now = await parts()
    const lit = await page.evaluate(() => { const a = window.__bastions.cityRaid().group.getObjectByName('buildable-defense-traps').children[2].geometry.attributes.aLook; return Math.max(a.getX(0), a.getX(1), a.getX(2)) })
    if (lit > 0.9 && !errors.lit) {
      errors.lit = true
      const [hurt, slow] = await page.evaluate(() => { const r = window.__bastions.cityRaid().raid.raiders; return [r.some((o) => o.hp < o.most), r.some((o) => o.slow > 0)] })
      say('one goes off: raiders are hurt and slowed', hurt && slow, `${hurt} ${slow}`)
      await run(0.3)
      await shot('fired', [9, 5, 79], [2, 0.6, 89])
      await shot('fired-wall')
    }
  }
  say('it went off', !!errors.lit)
  say('its gauge stands while it is armed again; free places are not marked in a wave', now.gauge > 0 && now.sheet === 3 && !now.sign, JSON.stringify(now))
  await run(4)
  await shot('recharge', [9, 5, 79], [2, 0.6, 89])
  await shot('recharge-wall')
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.waitForTimeout(300)
  say('gone with the raid', !await page.evaluate(() => window.__bastions.cityRaid()))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
