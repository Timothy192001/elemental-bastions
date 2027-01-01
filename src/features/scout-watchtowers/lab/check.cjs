// The towers in the built game: PASS / FAIL, and pictures. Takes about a minute a part; run the parts side by side.
// env: PART (yard | raid | defend | attack), ROOT (dist), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const part = env.PART || 'raid'
const el = env.EL || 'stone'
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part}: ${what}`, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /scout-watchtowers/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + f + '"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, el)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${part}-${el}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /scout|watchtower/i.test(b.id + b.className + b.textContent)).length)
  if (part === 'yard' || part === 'raid') {
    await page.evaluate(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 300 })
    await frames(2)
    const view = async (from, to, n, after = 2) => {
      await page.evaluate(([a, b]) => { window.__bastions.cityView(a, b); window.__bastions.cityRun(0.03, true) }, [from, to])
      await frames(after)
      await shot(n)
    }
    if (part === 'yard') {
      await view([14, 2.2, 22], [22, 7.5, 41], 'inside')
      await view([15, 9, 55], [22.5, 8, 41.5], 'outside')
    } else {
      await page.evaluate(() => window.__bastions.cityDefend(true))
      await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 300 })
      await frames(3)
      await page.evaluate(() => document.querySelector('.ebwp-go')?.click())
      const read = () => page.evaluate(() => {
        const g = window.__bastions.cityRaid().group.getObjectByName('scout-watchtowers')
        const m = g?.getObjectByName('scout-marks')
        return g && { marked: m.visible, flag: g.getObjectByName('scout-flags').instanceMatrix.array[5] }
      })
      const before = await read()
      say('towers stand, flags down', before && !before.marked && before.flag < 0.5, JSON.stringify(before))
      await view([30, 9.5, 47], [38, 10.5, 41], 'down')
      await page.evaluate(() => { window.__bastions.cityView(null); window.__bastions.cityRaid().raid.sound() })
      let now = null
      for (let i = 0; i < 25 && !now?.marked; i++) { await page.evaluate(() => window.__bastions.cityRun(0.4, false)); await frames(2); now = await read() }
      await frames(8)
      now = await read()
      say('a wave comes: flags up, road marked', now?.marked && now.flag > 0.8, JSON.stringify(now))
      await shot('screen')
      await view([6, 15, 47], [2, 0, 72], 'marked', 1)
      await view([28, 11, 54], [38, 11.5, 41], 'up', 1)
      await page.evaluate(() => window.__bastions.cityDefend(false))
      await frames(3)
      say('gone with the raid', await page.evaluate(() => !window.__bastions.cityRaid()))
    }
  } else {
    await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), [part === 'defend' ? 'defender' : 'attacker', el, env.FOE || (el === 'flame' ? 'stone' : 'flame')])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    // (the match's own field is not handed out: the feature is asked through its lookouts' doing)
    const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
    const nearest = () => page.evaluate(() => {
      const m = window.__bastions.siegeMatch()
      let far = Infinity
      for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length) far = Math.min(far, m.ground.field.wall.faceZ - b.q.members.reduce((n, s) => n + s.z, 0) / b.q.members.length)
      return far
    })
    await frames(3)
    const pin = (a, b) => page.evaluate(([p, q]) => window.__bastions.pinCamera(p, q), [a, b])
    await pin([-29, 11, -56], [-38.5, 12.5, -41.5])
    await frames(3)
    await shot('down')
    if (part === 'attack') { await page.keyboard.press('o'); await frames(2); await page.keyboard.press('1') }
    for (let i = 0; i < 45 && (await nearest()) > 72; i++) await run(1)
    const far = await nearest()
    say('a wave comes near', far <= 72, `${far.toFixed(0)} m`)
    await frames(14)
    await shot('up')
    const x = await page.evaluate(() => {
      let near = null
      for (const b of window.__bastions.siegeMatch().bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!near || b.q.members[0].z > near.z)) near = b.q.members[0]
      return near.x
    })
    await pin([x * 0.8, 14, -54], [x, 0, -86])
    await frames(2)
    await shot('marked')
    await pin([0, 17, -98], [0, 6, -44])
    await frames(2)
    await shot('wall')
    await page.evaluate(() => window.__bastions.pinCamera(null))
    await frames(2)
    await shot('screen')
  }
  say('no button of ours', (await buttons()) === 0)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
