// Photo mode in the running game: its button, the cleared page, the camera, the filters, the saved picture, and everything
// as it was afterwards; PASS / FAIL. About a minute a part on a software renderer.
// env: PART=city (the walkable city) | raid (after "Defend") | siege (after the base's own siege), SIZE=wide (844x390 touch)
// | up (390x844 touch) | desk (1000x640), FACTION (flame), ROOT=<built folder> (else the dev server on PORT, 47321),
// OUT=<folder> (pictures)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const part = env.PART || 'city'
const size = env.SIZE || 'wide'
const faction = env.FACTION || 'flame'
const [width, height] = { wide: [844, 390], up: [390, 844], desk: [1000, 640] }[size]
const touch = size !== 'desk'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm' }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part} ${size}: ${what}`, ok ? '' : typeof more === 'string' ? more : JSON.stringify(more)) }

/** Every visible button that lies over another, is under 44 px or sticks out of the page. */
const faults = (sel) => {
  const all = [...document.querySelectorAll('button,.ebgd-hint,.ebcx-disc')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getClientRects().length)
  const box = (e) => e.getBoundingClientRect()
  const out = []
  for (const b of document.querySelectorAll(sel)) {
    if (!all.includes(b)) continue
    const r = box(b)
    const name = b.textContent.trim()
    if (r.height < 43.5 || r.width < 43.5) out.push(`${name} is small: ${r.width}x${r.height}`)
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${name} sticks out`)
    if (b.scrollWidth > b.clientWidth + 1) out.push(`${name} is cut off`)
    for (const o of all) {
      if (o === b || o.contains(b) || b.contains(o)) continue
      const q = box(o)
      if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 0.5 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0.5) out.push(`${name} lies on ${o.textContent.trim() || o.className}`)
    }
  }
  return out
}

;(async () => {
  let url = `http://127.0.0.1:${env.PORT || 47321}/`
  let server
  if (env.ROOT) {
    const root = path.resolve(env.ROOT)
    server = http.createServer((q, r) => {
      let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
      if (f.endsWith('/')) f += 'index.html'
      if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
      r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' })
      fs.createReadStream(f).pipe(r)
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${server.address().port}/`
  }
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', acceptDownloads: true, ...(touch ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /photo mode/i.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${part}-${size}-${n}.jpg`), type: 'jpeg', quality: 86 })
  }
  const frames = (n) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  const at = () => page.evaluate(() => { const i = window.__bastions.cityInfo(); return i && (i.defense ? i.defense.on : i.at) })
  const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)

  await page.goto(url)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  let door = '.ebsn-open'
  if (part === 'siege') {
    door = '#end .ebsn-after'
    await page.evaluate((f) => void window.__bastions.startSiege('defender', f, f === 'tide' ? 'stone' : 'tide'), faction)
    await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300 })
    await page.evaluate(() => { const b = window.__bastions; b.siegeSkip(); b.siegeMatch().retreat(); b.forceEnd('lose') })
  } else {
    await page.evaluate((f) => window.__bastions.openCity(f), faction)
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
    if (part === 'raid') {
      door = '.ebcw-end .ebsn-after'
      await page.evaluate(() => window.__bastions.cityDefend(true))
      await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 200 })
      say('no button while the raid is on', !(await page.locator('.ebsn-open').isVisible()))
      await page.evaluate(() => window.__bastions.cityRaid().city.hitWall('war-gate', 99999))
    }
  }
  await page.waitForSelector(door, { state: 'visible' })
  await frames(4)
  await page.waitForTimeout(700)
  await shot('0-door')
  let wrong = await page.evaluate(faults, door)
  say('the way in is clear of everything', !wrong.length, wrong)
  if (part === 'city') {
    await press('.ebgd-root .ebgd-hint button:last-of-type') // "Skip guide": the rows move up
    await page.waitForTimeout(900)
    await frames(3)
    wrong = await page.evaluate(faults, door)
    say('and without the new player\'s hint', !wrong.length && (await page.locator(door).isVisible()), wrong)
    await shot('0-door-later')
  }

  const before = await page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.textContent.trim()).join('|'))
  const stood = await at()
  await press(door)
  await page.waitForSelector('.ebpt-root.ebsn-on')
  await frames(2)
  await shot('1-open')
  const left = await page.evaluate(() => [...document.querySelectorAll('button,.ebcw-state,#hud,#end,.ebct-top,.ebcx-strip')].filter((e) => !e.closest('.ebpt-root') && e.checkVisibility()).map((e) => e.className || e.id))
  say('the HUD is gone', !left.length, left)
  wrong = await page.evaluate(faults, '.ebpt-root button')
  say('its buttons fit', !wrong.length, wrong)
  const labels = await page.evaluate(() => [...document.querySelectorAll('.ebpt-root button')].map((b) => b.textContent))
  say('filters, Save image, Hide, Done', labels.join() === 'None,Flame,Tide,Stone,Gale,Save image,Hide buttons,Done', labels)

  /** The page's picture without buttons, as bytes. */
  const seen = async () => { await frames(2); return (await page.screenshot({ type: 'png' })).toString('base64') }
  const apart = (a, b) => page.evaluate(async ([x, y]) => {
    const load = async (s) => {
      const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob())
      const c = new OffscreenCanvas(96, 96).getContext('2d')
      c.drawImage(i, 0, 0, 96, 96)
      return c.getImageData(0, 0, 96, 70).data // (the city's name is written at the bottom of the saved one)
    }
    const [p, q] = [await load(x), await load(y)]
    let sum = 0
    for (let i = 0; i < p.length; i++) sum += Math.abs(p[i] - q[i])
    return sum / p.length
  }, [a, b])
  await page.keyboard.press('h')
  await page.waitForTimeout(400)
  const natural = await seen()
  // the camera: a drag turns it, the arrows and the wheel too; the hero stays where they are
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.down()
  await page.mouse.move(width / 2 + 90, height / 2 - 20, { steps: 3 })
  await page.mouse.up()
  await frames(4)
  const turned = await seen()
  say('a drag turns the camera', (await apart(natural, turned)) > 3, await apart(natural, turned))
  await page.mouse.wheel(0, 500)
  await page.keyboard.down('w')
  await frames(6)
  await page.keyboard.up('w')
  await shot('2-turned')
  if (stood) { const now = await at(); say('the hero stands still', Math.hypot(now.x - stood.x, now.z - stood.z) < 0.02, [stood, now]) }
  await page.mouse.click(width / 2, height / 3)
  say('a tap brings the buttons back', await page.waitForSelector('.ebpt-main', { state: 'visible', timeout: 8000 }).then(() => true, () => false))

  const plain = await seen()
  for (const name of ['flame', 'tide', 'stone', 'gale']) {
    await page.keyboard.press('t')
    const pressed = await page.evaluate(() => document.querySelector('.ebsn-looks [aria-pressed=true]').textContent.toLowerCase())
    if (pressed !== name) say(`T goes to ${name}`, false, pressed)
    await shot(`3-${name}`)
  }
  await press('.ebsn-looks button:nth-child(2)')
  await page.keyboard.press('h')
  await page.waitForTimeout(400)
  const [file, flame] = await Promise.all([page.waitForEvent('download'), (async () => { const s = await seen(); await page.keyboard.press('p'); return s })()])
  const png = fs.readFileSync(await file.path())
  if (env.OUT) fs.writeFileSync(path.join(env.OUT, `${part}-${size}-saved.png`), png)
  say('Save image gives a PNG', /\.png$/.test(file.suggestedFilename()) && png.length > 20000 && png.readUInt32BE(0) === 0x89504e47, [file.suggestedFilename(), png.length])
  const same = await apart(flame, png.toString('base64'))
  const far = await apart(plain, flame)
  say('the saved picture is the one on the page, filter and all', same < 5 && far > same * 1.5, { same, far })

  await page.keyboard.press('Escape')
  await page.waitForSelector('.ebpt-root', { state: 'detached' })
  await frames(3)
  const back = await page.evaluate(() => ({ open: !!window.__bastions.cityInfo() || !!window.__bastions.siegeInfo(), left: document.querySelectorAll('.ebsn-film,[data-ebpt-path],[data-ebpt-keep]').length, filter: [...document.querySelectorAll('canvas')].some((c) => c.style.filter) }))
  say('Escape closes the mode and nothing else', back.open && !back.left && !back.filter, back)
  await page.waitForTimeout(600)
  const now = await page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.textContent.trim()).join('|'))
  say('the page is as it was', now === before, [before, now])
  wrong = await page.evaluate(faults, door)
  say('and the way in still clear', !wrong.length, wrong)
  await shot('4-back')
  if (part === 'city') {
    await page.evaluate(() => window.__bastions.cityWarp(0, 24, Math.PI))
    const a = await at()
    await page.keyboard.down('w')
    await page.waitForTimeout(100)
    await page.evaluate(() => window.__bastions.cityRun(1))
    await page.keyboard.up('w')
    const b = await at()
    say('and W walks again', Math.hypot(a.x - b.x, a.z - b.z) > 1, [a, b])
    await press(door)
    await page.waitForSelector('.ebpt-root')
    await page.evaluate(() => window.__bastions.closeCity())
    await frames(3)
    say('the city closing takes it along', !(await page.locator('.ebpt-root').count()) && !(await page.locator('.ebsn-open').count()))
  }
  say('no errors', !errors.length, errors)
  await browser.close()
  server?.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
