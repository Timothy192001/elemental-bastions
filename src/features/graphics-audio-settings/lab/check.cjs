// "Graphics & audio" in the built game (`npm run build` first): from the base's Menu drawer, with a real tap, on both phone
// sizes and a computer. PASS / FAIL for each. env: OUT=<folder> (pictures), ONLY=844x390 (one size), ROOT (dist).
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const env = process.env
const root = path.resolve(env.ROOT || path.join(__dirname, '../../../../dist'))
const sizes = [[844, 390], [390, 844], [1280, 800]].filter(([w, h]) => !env.ONLY || env.ONLY === `${w}x${h}`)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
let bad = 0

const server = http.createServer((q, r) => {
  const file = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'))
  if (!file.startsWith(root) || !fs.existsSync(file)) return r.writeHead(404).end()
  r.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(r)
})

async function run(browser, [width, height]) {
  const phone = Math.min(width, height) < 500
  const name = `${width}x${height}`
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, what, ok ? '' : more) }
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/switched off|graphics and audio/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', version: 2 }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  })
  const press = (sel) => (phone ? page.tap(sel) : page.click(sel))
  const shot = async (what) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${name}-${what}.jpg`), type: 'jpeg', quality: 85 })
  }
  // (a software renderer takes seconds a frame: the city is held still, the computer's is Medium for its shadows)
  const walkIn = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate((quality) => window.__bastions.openCity(undefined, { quality }), phone ? 'low' : 'medium')
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && !document.querySelector('.ebct-veil') && document.querySelector('.ebgv-open'), null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  const open = async () => {
    await press('.eb-hud-menu-btn')
    await press('.ebhc-tile:has-text("Graphics & audio")')
    await page.waitForSelector('.ebgv-panel')
  }
  const kept = () => page.evaluate(() => ({ ...JSON.parse(localStorage.getItem('eb_settings')), shadows: JSON.parse(localStorage.getItem('elemental-bases-settings-v1') || '{}').shadows, mix: window.__bastions.mixInfo().levels }))
  const slide = async (key, to) => {
    const b = await page.locator(`.ebgv-panel [data-key=${key}]`).boundingBox()
    const at = [b.x + 12 + (b.width - 24) * to, b.y + b.height / 2]
    await (phone ? page.touchscreen.tap(...at) : page.mouse.click(...at))
  }
  const near = (a, b) => Math.abs(a - b) < 0.03

  await walkIn()
  say('no button of its own on the HUD', await page.evaluate(() => document.querySelector('.ebgv-open').getClientRects().length === 0))
  await open()
  const wrong = await page.evaluate(() => {
    const panel = document.querySelector('.ebgv-panel')
    const box = (e) => e.getBoundingClientRect()
    const p = box(panel)
    const out = []
    if (p.x < 0 || p.y < 0 || p.right > innerWidth || p.bottom > innerHeight) out.push('off the page')
    const body = panel.querySelector('.ebgv-body')
    if (body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1) out.push(`scrolls ${body.scrollHeight} in ${body.clientHeight}`)
    const all = [...panel.querySelectorAll('button,input')]
    all.forEach((a, i) => {
      const b = box(a)
      const label = a.textContent || a.dataset.key
      if (b.width < 43.5 || b.height < 43.5) out.push(`small: ${label} ${b.width}x${b.height}`)
      if (!a.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) out.push(`covered: ${label}`)
      if (a.scrollWidth > a.clientWidth + 1) out.push(`cut: ${label}`)
      for (const o of all.slice(i + 1)) { const c = box(o); if (b.x < c.right - 0.5 && c.x < b.right - 0.5 && b.y < c.bottom - 0.5 && c.y < b.bottom - 0.5) out.push(`${label} x ${o.textContent || o.dataset.key}`) }
    })
    return out
  })
  say('fits, no overlap, a thumb\'s size', !wrong.length, wrong.join('; '))
  await shot('panel')
  for (const [preset, quality] of [['high', 'high'], ['medium', 'medium'], ['auto', 'auto'], ['mobile', 'low']]) {
    await press(`[data-preset=${preset}]`)
    say(`quality ${quality}`, (await kept()).quality === quality && await page.evaluate((p) => document.querySelector(`[data-preset=${p}]`).getAttribute('aria-pressed') === 'true', preset))
  }
  await press('.ebgv-switch:has([data-key=reduceMotion])')
  for (const [key, to] of [['master', 0.8], ['sfx', 0.6], ['music', 0.3]]) await slide(key, to)
  const k = await kept()
  say('reduce motion', k.reduceMotion === true)
  say('the volumes reach the game', near(k.mix.masterVolume, 0.8) && near(k.mix.sfxVolume, 0.6) && near(k.mix.musicVolume, 0.3), JSON.stringify(k.mix))
  if (!phone) {
    // the ground of the same still picture, with shadows and without: the ground they lay on is brighter, and no shader is made
    const look = async () => {
      await page.evaluate(() => { window.__bastions.cityRun(0.04, true) })
      return page.evaluate(() => {
        window.__bastions.cityRun(0.01, true)
        const c = document.createElement('canvas')
        c.width = 160; c.height = 100
        const g = c.getContext('2d')
        const from = document.querySelector('.ebct-root>canvas')
        g.drawImage(from, 0, from.height * 0.62, from.width * 0.7, from.height * 0.38, 0, 0, 160, 100)
        const d = g.getImageData(0, 0, 160, 100).data
        let sum = 0
        for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]
        return sum / (d.length / 4) / 3
      })
    }
    const withThem = await look()
    await shot('shadows-on')
    await press('.ebgv-switch:has([data-key=shadows])')
    const without = await look()
    await shot('shadows-off')
    await press('.ebgv-switch:has([data-key=shadows])')
    const again = await look()
    say('shadows go and come back in the base', without > withThem + 1 && Math.abs(again - withThem) < Math.abs(without - withThem) / 2, `${withThem} ${without} ${again}`)
  }
  await press('.ebgv-switch:has([data-key=shadows])')
  say('the switch is kept', (await kept()).shadows === false)
  await page.keyboard.press('Escape')
  say('Escape shuts it and not the city', await page.evaluate(() => !document.querySelector('.ebgv-panel') && !!window.__bastions.cityInfo()))
  await open()
  await press('[data-ebgv=back]')
  say('back leads to the Menu', await page.evaluate(() => !document.querySelector('.ebgv-panel') && !document.querySelector('.ebhc-backdrop').hidden))
  say('the game\'s panel is not left open', await page.evaluate(() => !document.getElementById('ebs-settings-overlay')))
  await walkIn()
  await open()
  const shown = await page.evaluate(() => ({ q: document.querySelector('[data-preset][aria-pressed=true]').textContent, ...Object.fromEntries([...document.querySelectorAll('.ebgv-panel [data-key]')].map((i) => [i.dataset.key, i.type === 'checkbox' ? i.checked : Number(i.value)])) }))
  say('all of it is there after a reload', shown.q === 'Low' && !shown.shadows && shown.reduceMotion && near(shown.master, 0.8) && near(shown.sfx, 0.6) && near(shown.music, 0.3), JSON.stringify(shown))
  say('no errors', !errors.length, errors.join('\n'))
  await ctx.close()
}

server.listen(0, '127.0.0.1', async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all(sizes.map((s) => run(browser, s).catch((e) => { bad++; console.log('FAIL', s.join('x'), e.message.slice(0, 500)) })))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})
