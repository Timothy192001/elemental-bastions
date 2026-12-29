// Run after building. Only the clock in the in-memory browser response
// is stepped. The game still owns placement, posing, rendering and input.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '../../../..', 'dist')
const out = process.env.OUT || '/tmp/siege-flight'
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' }
fs.mkdirSync(out, { recursive: true })
// A black WebGL frame can still have sharp lettering and a large JPEG.
// Read the captured scene between the bars, clear of Skip and the title.
async function sceneLight(page, jpeg) {
  return page.evaluate(async encoded => {
    const pixels = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
    const frame = await createImageBitmap(new Blob([pixels], { type: 'image/jpeg' }))
    const ctx = new OffscreenCanvas(32, 24).getContext('2d')
    ctx.drawImage(frame, frame.width * 0.2, frame.height * 0.25, frame.width * 0.6, frame.height * 0.46, 0, 0, 32, 24)
    frame.close()
    const data = ctx.getImageData(0, 0, 32, 24).data
    let lit = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] + data[i + 1] + data[i + 2] > 45) lit++
    }
    return Math.round(lit * 100 / (32 * 24))
  }, jpeg.toString('base64'))
}

async function main() {
  console.log('launch', new Date())
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--disable-crashpad-for-testing', '--single-process', '--no-zygote', '--in-process-gpu', '--ozone-platform=headless', '--disable-gpu-compositing', '--disable-frame-rate-limit', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1, viewport: { width: 211, height: 98 } })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', e => { console.log(e); errors.push(e.message) })
  page.on('console', m => {
    if (m.type() === 'error' || /flyover|THREE.WebGLProgram/.test(m.text())) {
      console.log(m.text().slice(0, 700))
      if (!/Failed to load resource/.test(m.text())) errors.push(m.text())
    }
  })
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    const file = path.join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
    if (!file.startsWith(root + '/') || !fs.existsSync(file)) return route.fulfill({ status: 404 })
    const ext = path.extname(file)
    let body = fs.readFileSync(file)
    if (ext === '.js') body = body.toString().replace(/this\.siege\.cutscene\.update\(\w+\)/, 'window.stepIntro(this.siege.cutscene)')
    await route.fulfill({ body, contentType: mime[ext] || 'application/octet-stream' })
  })
  await page.addInitScript(([quality, reduceMotion]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality, reduceMotion }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    window.share = 0
    window.stepIntro = c => {
      window.reel = c
      const goal = window.share * c.times.total
      if (c.t < goal) c.update(goal - c.t)
      else if (c.active) c.film()
      window.drawn = window.share
      if (window.stepping) window.__bastions.filmLook(true)
    }
  }, [process.env.QUALITY || 'medium', !!process.env.STILL])
  await page.goto('http://localhost:47299/')
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up)
  console.log('menu ready')
  await page.evaluate(foe => void window.__bastions.startSiege('attacker', 'flame', foe), process.env.FOE || 'stone')
  await page.waitForFunction(() => window.__bastions.siegeInfo()?.cut && !window.__bastions.loadInfo().up)
  const duration = await page.evaluate(() => window.reel?.times.total)
  console.log('intro seconds', duration)
  assert.equal(duration, 11.6)
  const sizes = [[844, 390], [390, 844]]
  for (const pct of (process.env.STEPS || '0,25,50,75,99.99,100').split(',').map(Number)) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.evaluate(p => {
        window.share = p / 100
        window.stepping = true
        window.drawn = -1
        window.__bastions.filmLook(false)
      }, pct)
      await page.waitForFunction(() => window.drawn === window.share || document.body.dataset.state === 'play')
      if (pct === 100) await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.evaluate(() => {
        window.__bastions.filmLook(true)
        // Settle the title as well as the camera when stepping several seconds.
        for (const anim of document.querySelector('.ebsw-root')?.getAnimations({ subtree: true }) || []) anim.finish()
      })
      const status = await page.evaluate(() => {
        const c = window.reel, scene = c.o.scene, eye = c.o.camera
        const boxes = [...document.querySelectorAll('.ebsw-root > :not([hidden])')].filter(e => e.offsetWidth).map(e => {
          const r = e.getBoundingClientRect()
          return [e.tagName, r.x, r.y, r.width, r.height].map(n => typeof n === 'number' ? Math.round(n) : n)
        })
        const objects = ['flyover-air','flyover-earthworks','siege-war-camp','field-works','siege-citadel'].filter(n => scene.getObjectByName(n)?.visible)
        return { state: document.body.dataset.state, boxes, objects, eye: eye.position.toArray().map(Math.round), fov: Math.round(eye.fov) }
      })
      const picture = await page.screenshot({ path: path.join(out, width + '-' + pct + '.jpg'), type: 'jpeg', quality: 94 })
      const lit = await sceneLight(page, picture)
      console.log(width, pct, lit + '% lit', JSON.stringify(status))
      assert(lit > 40, 'dark frame at ' + width + 'px, ' + pct + '%')
      const title = status.boxes.find(b => b[0] === 'H2')
      for (const [tag,x,y,w,h] of status.boxes) {
        assert(x >= 0 && y >= 0 && x+w <= width+1 && y+h <= height+1)
        if (tag === 'BUTTON') {
          assert(w >= 44 && h >= 44 && x+w <= width-44)
          assert(!title || y+h <= title[2])
        }
      }
      if (pct === 100) {
        assert.equal(status.state, 'play')
        assert(!status.objects.includes('flyover-air'))
      } else assert(status.objects.includes('flyover-air'))
    }
    sizes.reverse()
  }
  if (await page.evaluate(() => document.body.dataset.state === 'play')) {
    const progress = await page.evaluate(() => {
      const b = window.__bastions
      const start = b.snapshot().player.z
      b.hold({ forward: 1, yaw: 0 })
      b.advanceSim(0.4)
      b.hold({ forward: 0 })
      return b.snapshot().player.z - start
    })
    console.log('forward metres after handoff', progress)
    assert(progress > 0.05)
  }
  await browser.close()
  assert.deepEqual(errors, [])
}
main().catch(e => { console.error(e); process.exit(1) })
