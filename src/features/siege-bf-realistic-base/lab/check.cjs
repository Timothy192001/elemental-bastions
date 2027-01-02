// Built game only. Screenshots and console output stay outside the worktree.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../../../../dist')
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm' }
const { OUT = '/tmp/siege-fort', FOE = 'stone', CHROME_PATH = '/usr/bin/google-chrome', QUALITY = 'medium' } = process.env
const own = FOE === 'flame' ? 'tide' : 'flame'
const views = {
  flyover: [[-14, 27, -117], [0, 6, -25]],
  road: [[-7, 3.4, -77], [0, 6.5, -41]],
  gate: [[-2.6, 2.35, -56], [0, 5.2, -43]],
}
async function run() {
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing']
  let browser
  try {
    browser = await chromium.launch({ executablePath: CHROME_PATH, args })
  } catch (e) {
    console.warn('Using bundled Chromium', e.message.slice(0, 100))
    browser = await chromium.launch({ args: [...args, '--no-zygote', '--single-process', '--in-process-gpu'] })
  }
  const page = await browser.newPage({ viewport: { width: 250, height: 120 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(180000)
  page.on('pageerror', e => { console.error(e.message); process.exitCode = 1 })
  page.on('console', m => {
    if (/siege-bf-realistic-base|THREE.WebGLProgram|followers stay/.test(m.text())) {
      console.error(m.text().slice(0, 1400))
      process.exitCode = 1
    }
  })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const file = path.join(root, decodeURIComponent(url.pathname === '/' ? 'index.html' : url.pathname))
    if (url.hostname !== 'localhost' || !file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 })
    return route.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' })
  })
  await page.addInitScript(({ faction, quality }) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality }))
      localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    } catch {}
  }, { faction: own, quality: QUALITY })
  await page.goto('http://localhost/')
  const wait = f => page.waitForFunction(f, null, { polling: 250 })
  await wait(() => window.__bastions && !window.__bastions.loadInfo().up)
  console.log('Loading siege')
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [own, FOE])
  await wait(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up)
  await wait(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' })
  await page.evaluate(() => window.__bastions.filmLook(true))
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  fs.mkdirSync(OUT, { recursive: true })
  const shot = async (name, view) => {
    await page.evaluate(([from, to]) => {
      window.__bastions.pinCamera(from, to)
      window.__bastions.playOut(0.06, 0.03)
    }, view)
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => {
      window.__bastions.frameCost(1, false)
      done()
    }))))
    const file = path.join(OUT, FOE + '-' + page.viewportSize().width + '-' + name + '.png')
    await page.screenshot({ path: file })
    console.log(file, await page.evaluate(() => window.__bastions.drawInfo().calls))
  }
  for (const [width, height] of [[844,390],[390,844]]) {
    await page.setViewportSize({width, height})
    for (const [name, view] of Object.entries(views)) await shot(name, view)
    if (width === 844) {
      await shot('wall', [[13, 2.4, -54], [18, 4.8, -43]])
      await shot('walk', [[-7, 9, -31], [-17, 5, -42]])
    }
  }
  console.log('Stone programs', await page.evaluate(() => window.__bastions.programList().filter(s => s.includes('siege-coursed'))))
  await browser.close()
}
run().catch(e => { console.error(e); process.exit(1) })
