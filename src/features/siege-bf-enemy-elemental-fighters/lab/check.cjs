// The enemy elemental fighters in the built game: are they among the defenders at a soldier's height, do they cast, is every
// art told, does the elite come with the third wave in the match's own bar, does no giant come, is no shader made in the
// fight, is nothing left afterwards. PASS / FAIL, and pictures.
// env: ROOT (dist), SIZE (844x390; 390x844), OWN / FOE (flame / tide: the player's side and the defenders'), QUALITY (low),
//      OUT=<folder> for the pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const own = env.OWN || 'flame'
const foe = env.FOE || 'tide'
const ID = 'siege-bf-enemy-elemental-fighters'
const FACE = -43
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
  const browser = await chromium.launch({ executablePath: env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || m.text().includes(ID)) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: f }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, [own, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  // the walk-up: are they there already, on the wall?
  await page.waitForTimeout(1500)
  await shot('0-walkup')
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  const info = () => page.evaluate((id) => window.__bastions.siegeInfo()?.followers.find((f) => f.id === id) ?? null, ID)
  const champion = () => page.evaluate(() => window.__bastions.siegeInfo()?.followers.find((f) => f.id === 'siege-champions') ?? null)
  const heroScale = () => page.evaluate(() => { const m = window.__bastions.siegeMatch(); return [...(m?.figs?.values() ?? [])].filter((f) => f.key < 0).map((f) => f.scale) })
  const warp = (x, z) => page.evaluate(([a, b]) => { window.__bastions.warp(a, b); window.__bastions.setHealth(1) }, [x, z])
  const bar = () => page.evaluate(() => {
    const el = document.getElementById('ebw-bar')
    if (!el || el.hidden) return null
    const r = el.getBoundingClientRect()
    return { name: el.querySelector('.ebw-name')?.textContent, box: [r.left, r.top, r.right, r.bottom].map(Math.round), shown: r.width > 60 && r.height > 6 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && el.checkVisibility() }
  })
  async function shot(n) {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${own}-on-${foe}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  const programs = () => page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const p = b.programList(); b.filmLook(false); return p })
  const count = await buttons()

  let v = await info()
  say('fighters among the defenders', !!v && v.fighters.length >= 5, JSON.stringify(v && { up: v.up, kinds: v.fighters.map((f) => f.kind) }))
  say('every one at a soldier’s height', !!v && v.fighters.every((f) => f.scale === 1))
  say('some on the wall walk, some before it', !!v && v.fighters.some((f) => f.lift > 6) && v.fighters.some((f) => f.lift === 0 && f.z < FACE))
  say('the enemy hero at a soldier’s height', (await heroScale()).every((s) => s === 1), JSON.stringify(await heroScale()))
  // the front: the hero walks up the road, the line before them
  await warp(0, FACE - 26)
  await run(4)
  const before = await programs()
  let casting = null
  for (let i = 0; i < 60 && !casting; i++) {
    await warp(0, FACE - 26)
    await run(0.3)
    v = await info()
    casting = v.fighters.find((f) => f.state === 'windup') ?? null
  }
  say('they cast, told on the ground', !!casting, JSON.stringify(casting))
  await frames(3)
  await shot('1-cast')
  await run(1.2)
  await frames(3)
  await shot('2-landed')
  v = await info()
  say('what they cast lands', v.landed > 0, JSON.stringify({ casts: v.casts, landed: v.landed, soldiersHit: v.soldiersHit, heroHits: v.heroHits }))

  // close up: beside one of the line, on the field
  const line = v.fighters.find((f) => f.up && f.lift === 0 && f.kind === 'line')
  if (line) {
    await warp(line.x + 1.5, line.z - 6)
    await run(0.6)
    await frames(4)
    await shot('3-close')
  }

  // the third wave: the elite, a person, in the bar; no champion
  for (let i = 0; i < 50 && !(await info()).elite.present; i++) {
    await warp(0, FACE - 30)
    await run(2)
  }
  v = await info()
  const elite = v.fighters.find((f) => f.elite)
  say('the elite comes with the third wave', v.elite.present && v.wave === 3 && elite.scale === 1, JSON.stringify(v.elite))
  if (elite) await warp(elite.x, elite.z - 9)
  await run(0.5)
  await frames(4)
  const b = await bar()
  say('its health in the match’s own bar', !!b && b.shown && b.name.includes(v.elite.name), JSON.stringify(b))
  await shot('4-elite')
  const ch = await champion()
  say('no giant champion in this siege', !ch || ch.now === null, JSON.stringify(ch))
  const after = await programs()
  const old = [...before]
  const made = after.filter((p) => { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); return i < 0 })
  // (ours have no shader text of their own: a program with some is another feature's, told but not failed here)
  const others = made.filter((p) => /onBeforeCompile|eb-surge/.test(String(p)))
  say('no shader of ours is made in the fight', made.length === others.length, made.filter((p) => !others.includes(p)).map((p) => String(p).slice(0, 200)).join(' | '))
  if (others.length) console.log('NOTE other features made', others.length, 'programs in the fight:', [...new Set(others.map((p) => String(p).match(/eb-[a-z-]+/)?.[0] ?? 'onBeforeCompile'))].join(', '))
  say('no button is added', (await buttons()) <= count)
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await frames(10)
  say('nothing is left of them', (await page.evaluate(() => window.__bastions.siegeInfo())) === null)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
