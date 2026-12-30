// Run from the repository root against dist. OUT selects a directory outside the tree.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const env = process.env
const out = env.OUT || '/tmp/bfc-shots'
fs.mkdirSync(out, { recursive: true })
const root = path.resolve('dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
;(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROME_PATH, args: ['--no-sandbox', '--disable-crashpad-for-testing', '--disable-crash-reporter', '--no-zygote', '--single-process', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(240000)
  page.on('pageerror', console.error)
  page.on('console', m => { if (/error|warning/.test(m.type()) && !/Failed to load resource|ReadPixels/.test(m.text())) console.log(m.text().slice(0, 1500)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"flame"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', reduceMotion: false }))
  })
  // Serve dist directly through Playwright, including in offline sandboxes.
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.hostname !== 'localhost') return route.abort()
    const f = path.join(root, decodeURIComponent(url.pathname === '/' ? 'index.html' : url.pathname))
    if (!f.startsWith(root + '/') || !fs.existsSync(f)) return route.fulfill({ status: 404 })
    const contentType = types[path.extname(f)]
    if (env.BASELINE && f.endsWith('.js')) {
      const src = fs.readFileSync(f, 'utf8')
      const body = src.replace(/(id:"siege-bf-crowd-soldiers",label:"Battlefield ranks",modes:\["siege"\],)mount\(/, '$1skipMount(')
      if (body !== src) console.log('Control mount disabled')
      return route.fulfill({ contentType, body })
    }
    return route.fulfill({ contentType, path: f })
  })
  await page.goto('http://localhost/')
  await page.waitForFunction(() => window.__bastions?.warmed() && !window.__bastions.loadInfo().up, null, { polling: 300 })
  console.log('warm')
  await page.evaluate(() => void window.__bastions.startSiege('attacker', 'flame', 'stone'))
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const field = await page.evaluate(() => {
    window.__bastions.filmLook(true)
    return window.__bastions.siegeMatch().ground.field
  })
  const shot = async (name, width, x, z, bench) => {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 844 })
    const data = await page.evaluate(({ x, z, bench }) => {
      const b = window.__bastions
      if (x != null) b.warp(x, z)
      b.frameCost(3, false)
      const frames = []
      for (let i = 0; i < (bench ? 15 : 1); i++) {
        const f = b.frameCost(1, false)
        frames.push({ ms: +(f.visuals + f.render).toFixed(2), vis: f.visuals, calls: f.calls, tris: f.tris })
      }
      return { tier: b.perfInfo().tier, ranks: b.siegeInfo().followers.find(f => f.id === 'siege-bf-crowd-soldiers'), frames }
    }, { x, z, bench })
    console.log(name, width, JSON.stringify(data))
    if (data.tier !== 'medium') throw Error('Unexpected graphics tier ' + data.tier)
    if (env.BASELINE && data.ranks) throw Error('Control still has battlefield ranks')
    if (!env.BASELINE && !data.ranks?.total) throw Error('Missing ranks')
    const median = key => data.frames.map(f => f[key]).sort((a, b) => a - b)[data.frames.length >> 1]
    console.log('Median', name, width, median('ms'), 'ms', median('vis'), 'visuals', median('calls'), 'calls', median('tris'), 'triangles')
    await page.screenshot({ path: path.join(out, name + '-' + width + '.png') })
  }
  const face = field.wall.faceZ
  for (const width of [844, 390]) {
    await shot('camp', width, 0, field.camp.maxZ + 6, true)
    await shot('road', width, -4, face - 92, false)
    await shot('front', width, 11, face - 42, true)
    await shot('wall', width, -12, face - 21, false)
  }
  await browser.close()
})().catch(e => { console.error(e); process.exit(1) })
