// Squad formations in the built game, by the Orders drawer's own tiles: PASS / FAIL.
// env: PART (attack | defend | raid), ROOT (dist), SIZE (844x390; 390x844), EL / FOE, UP (6: how high the camera stands), OUT=<folder for pictures>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((el) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + el + '"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, env.EL || 'flame')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const part = env.PART || 'attack'
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${part}-${env.EL || 'flame'}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((b) => b.id || b.className).sort().join(' '))
  const tap = async (id) => {
    // (the drawer's own keys: its button, then the tile's number)
    const key = { charge: '1', hold: '2', flank: '3', rally: '4' }[id]
    await page.keyboard.press(part === 'raid' ? 'q' : 'o')
    await frames(2)
    const tiles = await page.evaluate(() => [...document.querySelectorAll('[class*="ebod-"]')].map((e) => e.className + ':' + e.textContent).join(' | ').slice(0, 300))
    await page.keyboard.press(key)
    await frames(2)
    return tiles
  }
  if (part === 'raid') {
    await page.evaluate(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready ?? window.__bastions.cityInfo(), null, { polling: 300 })
    await frames(3)
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 300 })
    await frames(4)
    const look = () => page.evaluate(() => {
      const r = window.__bastions.cityRaid()
      const mesh = r.group.getObjectByName('squad-pennants')
      const g = r.walls.garrison
      const at = r.walls.posts.posts.filter((p) => !p.up && p.stance !== 'shoot' && p.stance !== 'gunner' && g.living.some((s) => s.id === p.soldier && s.role === 'guard')).map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).sort()
      return { pennants: mesh?.count ?? -1, signs: mesh ? [...mesh.geometry.getAttribute('aLook').array.slice(0, mesh.count * 2)] : [], at: at.join(' '), order: r.walls.posts.order }
    })
    let before = ''
    const seen = new Set()
    for (const id of ['hold', 'flank', 'charge']) {
      const tiles = await tap(id)
      await page.evaluate(() => window.__bastions.cityRun(5, false))
      // from above and behind, over the way they face
      const [x, z] = await page.evaluate(() => { const r = window.__bastions.cityRaid(), p = r.group.getObjectByName('squad-pennants').instanceMatrix.array; return [p[12], p[14]] })
      await page.evaluate(([a, b]) => window.__bastions.cityView(b > 45 ? [a - 1, 9, b + 10] : [a - 1, 11, b - 11], [a, 0.5, b]), [x, z])
      await page.evaluate(() => window.__bastions.cityRun(0.1, true))
      await frames(3)
      const v = await look()
      console.log(id, JSON.stringify(v), id === 'hold' ? tiles : '')
      say(`${id}: a pennant`, v.pennants >= 1)
      seen.add(v.at)
      // (the raid's own buttons fade in with the first order)
      before ||= await buttons()
      await shot(id)
    }
    say('three orders, three formations', seen.size === 3)
    { const more = (await buttons()).split(' ').filter((b) => !before.split(' ').includes(b)); say('no new button', !more.length, more.join(' ')) }
    await page.evaluate(() => { const r = window.__bastions.cityRaid(); if (!r.raid.living.length) r.raid.sound(); let t = 0; do window.__bastions.cityRun(1, false); while (++t < 40 && !(r.raid.living.length > 5 && Math.min(...r.raid.living.map((q) => q.z)) < 86)) })
    await page.evaluate(() => { const l = window.__bastions.cityRaid().raid.living, z = Math.min(...l.map((r) => r.z)); window.__bastions.cityView([2, 9, z - 8], [0, 0.5, z + 3]); window.__bastions.cityRun(0.1, true) })
    await frames(3)
    const v = await look()
    console.log('wave', JSON.stringify(v))
    say('the raiders carry theirs', new Set(v.signs.filter((_, i) => i % 2 === 0)).size === 2, JSON.stringify(v.signs))
    await shot('wave')
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await frames(3)
    say('gone with the raid', await page.evaluate(() => !window.__bastions.cityRaid()?.group.parent))
  } else {
    await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), [part === 'defend' ? 'defender' : 'attacker', env.EL || 'flame', env.FOE || 'stone'])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    const mine = part === 'defend' ? 'defend' : 'attack'
    const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
    const look = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'squad-formations'))
    // stand behind a squad of either side and look at it
    const near = (side, back) => page.evaluate(([s, d, up]) => {
      const m = window.__bastions.siegeMatch()
      const b = [...m.bands.values()].filter((q) => q.q.side === s && q.q.members.length > 3 && !q.onWall)[0]
      if (!b) return null
      const l = b.q.members[0]
      window.__bastions.pinCamera([l.x - b.q.hx * d, +up, l.z - b.q.hz * d], [l.x, 1, l.z])
      return b.id
    }, [side, back, env.UP || 6])
    await run(2)
    const before = await buttons()
    for (const [id, want, answer] of [['hold', 'wall', 'skirmish'], ['charge', 'wedge', 'wall'], ['flank', 'skirmish', 'wedge']]) {
      const tiles = await tap(id)
      await run(id === 'hold' ? 14 : 5)
      const v = await look()
      console.log(id, JSON.stringify(v), id === 'hold' ? tiles : '')
      say(`${id}: ${want}, answered by ${answer}`, v?.call === want && v.answer === answer)
      await near(mine, 9)
      await frames(3)
      await shot(id)
      if (await near(mine === 'attack' ? 'defend' : 'attack', -9)) {
        await frames(3)
        await shot(`${id}-foe`)
      }
      await page.evaluate(() => window.__bastions.pinCamera(null))
      await frames(2)
      if (id === 'charge') await shot('screen')
    }
    { const more = (await buttons()).split(' ').filter((b) => !before.split(' ').includes(b)); say('no new button', !more.length, more.join(' ')) }
    const c = await page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const v = b.frameCost(8); b.filmLook(false); return v })
    console.log('a frame:', JSON.stringify(c))
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
