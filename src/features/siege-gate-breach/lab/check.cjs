// The War Gate's wear in the built game (`npm run build` first): PASS / FAIL, and pictures at 25%, 60% and 90% damage.
// env: FACTION (the defended city: tide), SIZE=720x450, QUALITY (low), OUT=<folder>, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '720x450').split('x').map(Number)
const faction = env.FACTION || 'tide'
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
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /gate-breach|switched off/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(([f, q]) => { window.__bastions.openCity(f, { quality: q, time: 'goldenHour' }) }, [faction, quality])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.evaluate(() => window.__bastions.cityHold(true))
  const sheet = (n) => page.evaluate((n) => !!window.__bastions.cityRaid().group.getObjectByName(`siege-gate-breach-${n}`), n)
  await page.waitForFunction(() => window.__bastions.cityRaid().group.getObjectByName('siege-gate-breach-left'), null, { polling: 100 })
  say('it is there with the raid', await sheet('right') && await sheet('stone'))
  /** Marks whole or coming on each surface. */
  const marks = () => page.evaluate(() => Object.fromEntries(['left', 'right', 'stone', 'soot'].map((n) => {
    const a = window.__bastions.cityRaid().group.getObjectByName(`siege-gate-breach-${n}`).geometry.getAttribute('aWear')
    let k = 0
    for (let i = 0; i < a.count; i++) if (a.getY(i) > 0.5) k++
    return [n, k]
  })))
  /** The raid goes on in small steps, a page frame after each: the wear is laid by the page's own frame. */
  const run = (s) => page.evaluate(async (s) => {
    for (let t = 0; t < s - 1e-6; t += 0.2) {
      const { raid } = window.__bastions.cityRaid()
      raid.left = 60
      window.__bastions.cityRun(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    window.__bastions.cityRun(0.01, true)
  }, s)
  const hurt = (left) => page.evaluate((left) => { const p = window.__bastions.cityRaid().city.walls.parts.find((q) => q.id === 'war-gate'); p.hp = p.maxHp * left }, left)
  const view = (from, to) => page.evaluate(([from, to]) => window.__bastions.cityView(from, to), [from, to])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    const data = await page.evaluate(() => { window.__bastions.cityRun(1e-3, true); return document.querySelector('.ebct-root canvas').toDataURL('image/jpeg', 0.9) })
    fs.writeFileSync(path.join(env.OUT, `${faction}-${n}.jpg`), Buffer.from(data.split(',')[1], 'base64'))
  }
  const road = [[1.5, 3.2, 54], [0, 3, 42]]
  // (the crews stay in, so that nothing is mended but by this script)
  await page.evaluate(() => { const c = window.__bastions.cityRaid().city; c.between = false; c.endWave = () => {} })
  await view(...road)
  await run(0.3)
  say('a whole gate shows nothing', Object.values(await marks()).every((n) => n === 0), JSON.stringify(await marks()))
  // (the raid's other parts make shaders of their own at their first blow: only what our meshes are drawn with is asked after)
  await page.evaluate(() => {
    window.__wore = new Set()
    window.__bastions.cityRaid().group.traverse((o) => {
      if (!/^siege-gate-breach/.test(o.name)) return
      o.visible = true
      o.onAfterRender = (r) => { for (const p of r.info.programs) if (/siege-gate-breach/.test(p.cacheKey) || p === r.properties.get(o.material).currentProgram) window.__wore.add(p.id) }
    })
    window.__bastions.cityRun(1e-3, true)
  })
  const programs = () => page.evaluate(() => window.__wore.size)
  const before = await programs()
  await shot('0')
  let was = 0
  for (const d of [0.25, 0.6, 0.9]) {
    await hurt(1 - d)
    await run(0.4)
    const m = await marks()
    say(`${d * 100}% damage: more marks`, m.left > was && m.right > was && m.stone > 0, JSON.stringify(m))
    was = m.left
    await shot(String(d * 100))
  }
  say('no shader of its own was made by the damage', before > 0 && await programs() === before, `${before} -> ${await programs()}`)
  await view([3.4, 2.2, 47.5], [-0.5, 1.9, 41.6])
  await shot('near')
  await view([3.2, 2.4, 47.5], [6.2, 2.4, 44])
  await shot('turret')
  await view([-1.5, 2.6, 34], [0, 2.4, 42])
  await shot('yard')
  await view(...road)
  await hurt(1)
  await run(1.5)
  say('mended, it is whole again', Object.values(await marks()).every((n) => n === 0), JSON.stringify(await marks()))
  // blows of the raid's own: a ram at the doors
  await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); raid.wave = 1; raid.left = 0; raid.phase = 'rest' })
  await page.evaluate(async () => {
    const { raid } = window.__bastions.cityRaid()
    window.__bastions.cityRun(0.1)
    for (let i = 0; i < 40 && !raid.raiders.some((r) => r.kind === 'ram'); i++) window.__bastions.cityRun(0.1)
    for (const r of raid.raiders) if (r.kind !== 'torch') { r.z = r.kind === 'ram' ? 48 : 46.5; r.hp = 1e6 }
  })
  await view([7, 3.4, 52], [0, 1.8, 42])
  let bits = 0
  for (let i = 0; i < 6; i++) {
    await run(0.8)
    const n = await page.evaluate(() => { const m = window.__bastions.cityRaid().group.getObjectByName('siege-gate-breach-bits'); return m.visible ? 1 : 0 })
    if (n && !bits) await shot('ram')
    bits += n
  }
  const m = await marks()
  say('the raiders\' own blows mark it, and bits fly', m.left + m.right > 0 && bits > 0, JSON.stringify(m))
  const buttons = await page.evaluate(() => document.querySelectorAll('[class*="gate-breach"], [id*="gate-breach"]').length)
  say('nothing on the page', buttons === 0)
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await run(0).catch(() => {})
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
