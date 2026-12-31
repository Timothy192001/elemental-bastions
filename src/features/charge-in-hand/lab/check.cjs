// Holding a move's button until it is charged, then letting go, in the built game (`npm run build` first): PASS / FAIL, under a
// minute, most of it the game loading; run two at once. env: SIDE=earth|water|fire|air, FOE, MODE=duel|siege, SIZE=844x390,
// OUT=<folder> for pictures, ROOT=dist (a build without this feature fails the first line)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'water', MODE = 'duel', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
const FACTION = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }
const FOE = process.env.FOE || (SIDE === 'fire' ? 'water' : 'fire')
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
/** The most of the hero's upper half, fists and all, that a charge may burn out. */
const MOST = 0.08
let bad = 0
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, FACTION[SIDE])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  if (MODE === 'siege') await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [FACTION[SIDE], FACTION[FOE]])
  else await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', duel: { foe } }), [SIDE, FOE])
  await page.waitForFunction((siege) => {
    const b = window.__bastions
    if (b.loadInfo().up) return false
    if (siege) b.siegeSkip()
    else b.skipIntro()
    return document.body.dataset.state === 'play'
  }, MODE === 'siege', { polling: 100 })
  await B(() => {
    const b = window.__bastions
    b.filmLook(true)
    for (let i = 0; i < 60; i++) {
      const d = b.duelInfo?.()
      if (!d?.active || (d.phase === 'fight' && !d.standoff)) break
      b.duelSetup({ standoff: false }) // (no moves during a standoff)
      b.advanceSim(0.2)
    }
    b.playOut(1.6, 0.05)
  })
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  await page.setViewportSize({ width, height })

  /** `t` seconds of play a frame at a time, features too, then a picture from beside the hero; or from the game's own camera. */
  const play = async (t, own = false) => {
    for (let left = t; left > 1e-6; left -= 0.1) {
      await B((dt) => new Promise((r) => {
        const b = window.__bastions
        b.setHealth(1)
        b.stillFoes(60)
        b.playOut(dt, 1 / 30)
        requestAnimationFrame(() => r())
      }), Math.min(0.1, left))
    }
    await B((own) => {
      const b = window.__bastions
      const p = b.snapshot().player
      const a = p.yaw + 1.9
      b.pinCamera(own ? null : [p.x + Math.sin(a) * 2.1, p.y + 1.5, p.z + Math.cos(a) * 2.1], [p.x, p.y + 1.1, p.z])
      if (own) b.playOut(0.034, 0.034)
      b.frameCost(1, false)
    }, own)
  }
  const look = async (name) => {
    const png = await page.screenshot({ type: 'png' })
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${SIDE}-${MODE}-${name}.png`), png) }
    // the hero from the belt up, the fists and what they hold; not the sky, nor the ring on the ground
    return B(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const k = document.createElement('canvas')
      k.width = img.width
      k.height = img.height
      const g = k.getContext('2d')
      g.drawImage(img, 0, 0)
      const s = img.height
      const wide = Math.min(img.width, Math.round(s * 0.7))
      const { data } = g.getImageData((img.width - wide) >> 1, Math.round(s * 0.12), wide, Math.round(s * 0.46))
      let n = 0
      for (let i = 0; i < data.length; i += 4) if (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722 > 228) n++
      return n / (data.length / 4)
    }, 'data:image/png;base64,' + png.toString('base64'))
  }

  await play(0.1)
  const calm = await look('0-calm')
  const more = (v) => Math.max(0, v - calm)
  const pc = (v) => `${(100 * v).toFixed(1)}%`
  await page.keyboard.down('Digit1')
  await play(0.8)
  const half = more(await look('1-half'))
  await play(0.7)
  const full = more(await look('2-full'))
  const level = await B(() => Number.parseInt(document.querySelector('.ebch')?.textContent ?? '', 10))
  await play(0.03, true)
  await look('3-full-own-camera')
  await page.keyboard.up('Digit1')
  let thrown = 0
  for (const i of [4, 5, 6]) {
    await play(0.1)
    thrown = Math.max(thrown, more(await look(`${i}-thrown`)))
  }
  console.log(`     bar at the full charge: ${level}`)
  ok('a charge does not burn the hero out', Math.max(half, full) < MOST, `${pc(half)} and ${pc(full)} of the upper body and fists, more than before it`)
  // (what the move itself does as it lands is other features' to say: told, not judged)
  console.log(`     as it goes off: ${pc(thrown)}`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
