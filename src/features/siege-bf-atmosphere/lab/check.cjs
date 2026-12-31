// Pictures of the battlefield atmosphere in the built game, at 844x390 and 390x844. Dev only.
// Run from the repository root after `npm run build`:
//   OUT=/tmp/sbfa-after node src/features/siege-bf-atmosphere/lab/check.cjs
//   BASELINE=1 OUT=/tmp/sbfa-before node src/features/siege-bf-atmosphere/lab/check.cjs   (the plugin switched off)
// env: ROOT (built folder, default dist), FOE (the base's faction, default stone), EL (the player's, default flame),
// QUALITY (low | medium | high), CALM=1 (Reduce motion), CHROME_PATH. Pictures go to OUT, never into the tree.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const env = process.env
const out = env.OUT || '/tmp/sbfa-shots'
fs.mkdirSync(out, { recursive: true })
const root = path.resolve(env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const quality = env.QUALITY || 'medium'
;(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROME_PATH, args: ['--no-sandbox', '--disable-crashpad-for-testing', '--disable-crash-reporter', '--no-zygote', '--single-process', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.stack || e)))
  page.on('console', (m) => { if (/error|warning/.test(m.type()) && !/Failed to load resource|ReadPixels|GPU stall/.test(m.text())) console.log(m.type(), m.text().slice(0, 800)) })
  await page.addInitScript(([q, calm, faction]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: calm }))
  }, [quality, !!env.CALM, env.EL || 'flame'])
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname !== 'localhost') return route.abort()
    const f = path.join(root, decodeURIComponent(url.pathname === '/' ? 'index.html' : url.pathname))
    if (!f.startsWith(root + '/') || !fs.existsSync(f)) return route.fulfill({ status: 404 })
    const contentType = types[path.extname(f)] || 'application/octet-stream'
    if (env.BASELINE && f.endsWith('.js')) {
      const src = fs.readFileSync(f, 'utf8')
      const body = src.replace(/(id:"siege-bf-atmosphere",label:"[^"]*",modes:\["siege"\],)mount\(/, '$1skipMount(')
      if (body !== src) console.log('baseline: the atmosphere is switched off')
      return route.fulfill({ contentType, body })
    }
    return route.fulfill({ contentType, path: f })
  })
  await page.goto('http://localhost/')
  await page.waitForFunction(() => window.__bastions?.warmed() && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const report = (name) => page.evaluate(() => {
    const b = window.__bastions
    const f = b.frameCost(1, false)
    return { tier: b.perfInfo().tier, calls: f.calls, tris: f.tris, ms: +(f.visuals + f.render).toFixed(1), air: b.siegeInfo()?.followers?.find((x) => x.id === 'siege-bf-atmosphere') ?? null }
  })
  const snap = async (name, width) => {
    const r = await report(name)
    console.log(name, width, JSON.stringify(r))
    await page.screenshot({ path: path.join(out, `${name}-${width}.jpg`), type: 'jpeg', quality: 86 })
  }
  for (const width of [844, 390]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 844 })
    await page.evaluate(([el, foe]) => void window.__bastions.startSiege('attacker', el, foe), [env.EL || 'flame', env.FOE || 'stone'])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.evaluate(() => window.__bastions.filmLook(true))
    // the walk-up: its wide shots of the field and the base
    const cuts = new Set()
    for (let i = 0; i < 40 && (await page.evaluate(() => document.body.dataset.state)) === 'intro'; i++) {
      const cut = await page.evaluate(() => { const b = window.__bastions; b.frameCost(12, true); return b.siegeInfo()?.cut })
      if (cut && !cuts.has(cut) && cuts.size < 3) {
        cuts.add(cut)
        await page.evaluate(() => window.__bastions.frameCost(10, true))
        await snap(`intro-${cuts.size}`, width)
      }
    }
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    const field = await page.evaluate(() => window.__bastions.siegeMatch().ground.field)
    const face = field.wall.faceZ
    await page.evaluate(() => window.__bastions.frameCost(20, true))
    await snap('camp', width)
    await page.evaluate(([x, z]) => { const b = window.__bastions; b.warp(x, z); b.frameCost(30, true) }, [-4, face - 70])
    await snap('road', width)
    await page.evaluate(([x, z]) => { const b = window.__bastions; b.warp(x, z); b.frameCost(30, true) }, [10, face - 36])
    await snap('front', width)
    await page.evaluate(([x, z]) => { const b = window.__bastions; b.warp(x, z); b.camClose(16, 0.42); b.frameCost(30, true) }, [-8, face - 26])
    await snap('wall-wide', width)
    await page.evaluate(() => window.__bastions.camClose(5.6))
  }
  if (errors.length) console.log('page errors', errors.slice(0, 5))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
