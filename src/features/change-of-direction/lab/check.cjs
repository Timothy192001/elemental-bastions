// Changes of direction on the drawn body in the built game (`npm run build` first): PASS / FAIL, about a minute. The player of
// a duel, locked on to the foe, goes each of eight ways and then each of the others; measured on the bones.
//   node src/features/change-of-direction/lab/check.cjs
// env: OWN=fire FOE=earth, SIZES=844x390,390x844, OUT=<folder> for pictures, ROOT=dist (BEFORE=1: a build without the feature)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZES = '844x390,390x844', OUT, ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${OWN}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    const NAMES = ['pelvis', 'spine_03', 'Head', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r']
    const bones = (p) => {
      let hips = null
      H.debug().scene.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.7) hips = o
      })
      return NAMES.map((n) => (n === 'pelvis' ? hips : hips.getObjectByName(n)))
    }
    const W = { F: [1, 0], FR: [1, 1], R: [0, 1], BR: [-1, 1], B: [-1, 0], BL: [-1, -1], L: [0, -1], FL: [1, -1] }
    const go = (w) => H.hold({ forward: W[w][0], strafe: W[w][1] })
    const ready = (a, wait) => {
      H.hold({})
      H.duelHeal()
      H.stillFoes(600, true)
      H.warp(0, -2)
      H.warpFoe(0, 6)
      H.playOut(0.5, 1 / 60)
      H.lockOn(true)
      go(a)
      H.playOut(wait, 1 / 60)
    }
    /** the furthest any joint goes in one tick, against the hips, in the half second after the change */
    window.__jump = (a, b, wait) => {
      ready(a, wait)
      const list = bones(H.duelInfo().player)
      let last = null
      let most = 0
      go(b)
      for (let i = 0; i < 28; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        list[0].updateWorldMatrix(true, true)
        const now = list.map((o) => [...o.matrixWorld.elements].slice(12, 15))
        if (last) for (let k = 1; k < now.length; k++) most = Math.max(most, Math.hypot(...[0, 1, 2].map((x) => now[k][x] - now[0][x] - last[k][x] + last[0][x])))
        last = now
      }
      return most
    }
    window.__ways = Object.keys(W)
    const canvas = () => [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    /** eight frames of the game, one after the other, from `from` ticks after the change */
    window.__film = (a, b, wait, from) => {
      ready(a, wait)
      go(b)
      H.playOut(from / 60, 1 / 60)
      const sheet = document.createElement('canvas')
      sheet.width = 8 * 240
      sheet.height = 304
      const g = sheet.getContext('2d')
      for (let i = 0; i < 8; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H.duelInfo().player
        H.pinCamera([p.x - 2.6, 0.95, p.z + 0.4], [p.x, 0.8, p.z])
        H.frameCost(1, false, H.filmClock())
        g.drawImage(canvas(), i * 240, 0, 240, 304)
      }
      H.hold({})
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.9)
    }
    window.__still = async (a, b, wait, at) => {
      ready(a, wait)
      go(b)
      H.playOut(at / 60, 1 / 60)
      H.hold({})
      H.frameCost(1, false, H.filmClock())
      const img = new Image()
      img.id = 'lab-still'
      img.src = canvas().toDataURL('image/jpeg', 0.95)
      img.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0'
      await img.decode()
      canvas().after(img)
    }
  })
  const all = await B(() => {
    const out = []
    for (const a of window.__ways) for (const b of window.__ways) if (a !== b) out.push([Math.max(window.__jump(a, b, 0.6), window.__jump(a, b, 0.72)), `${a}>${b}`])
    return out.sort((x, y) => y[0] - x[0])
  })
  const over = all.filter((x) => x[0] > 0.3).length
  // (without the feature 8 to 10 of them, and one at 61 cm or more, for each of the four elements)
  ok('no joint jumps when the way changes', all[0][0] < 0.5 && over <= 6, `${over} of ${all.length} changes over 30 cm in a frame; worst ${all.slice(0, 4).map(([m, n]) => `${n} ${(m * 100).toFixed(0)} cm`).join(', ')}`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'))
    await page.setViewportSize({ width: 240, height: 304 })
    save('back-to-ahead.jpg', await B(() => window.__film('BR', 'FR', 0.6, 5)))
    save('back-to-left.jpg', await B(() => window.__film('BR', 'L', 0.6, 12)))
    for (const size of SIZES.split(',')) {
      const [width, height] = size.split('x').map(Number)
      await page.setViewportSize({ width, height })
      await B(async () => {
        for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
        await window.__still('BR', 'FR', 0.6, 10)
      })
      await page.screenshot({ path: path.join(OUT, `page-${size}.jpg`), type: 'jpeg', quality: 88 })
      await B(() => document.getElementById('lab-still').remove())
    }
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
