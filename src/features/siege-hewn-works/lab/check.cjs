// The siege works in the built game (`npm run build` first): PASS / FAIL and a sheet of pictures, about a minute, most of it loading.
//   OUT=<folder> node src/features/siege-hewn-works/lab/check.cjs
// env: SIDE=attack|defend, OWN=stone|flame|tide|gale, FOE=..., PAGE=1 the page as a player sees it at both phone sizes,
//      ROOT=dist (a build from before fails)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attack', OWN = 'flame', FOE = 'stone', ROOT = 'dist', OUT, PAGE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(([side, a, b]) => void window.__bastions.startSiege(side, a, b, { wallLevel: 5, turretLevel: 5 }), [SIDE === 'attack' ? 'attacker' : 'defender', OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const first = await page.evaluate(() => window.__bastions.programList().length)
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  if (OUT && PAGE) for (const [width, height] of [[844, 390], [390, 844]]) {
    // (the window sometimes answers with an error and is resized all the same)
    await page.setViewportSize({ width, height }).catch(() => {})
    await page.evaluate(async () => {
      const H = window.__bastions
      // the attackers' tent at the first turn of the road
      const all = []
      for (const s of window.__scenes) s.getObjectByName('medic-tents')?.traverse((o) => { if (o.name === 'medic-ring') { o.geometry.computeBoundingSphere(); all.push(o.geometry.boundingSphere.center) } })
      H.hold({ yaw: 0 })
      H.warp(all[1].x + 1.5, all[1].z - 6)
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `page-${SIDE}-${OWN}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.setViewportSize({ width: 480, height: 300 }).catch(() => {})
  const got = await page.evaluate(async () => {
    const H = window.__bastions
    H.hold({})
    H.filmLook(true)
    const find = (name) => { for (const s of window.__scenes) { const o = s.getObjectByName(name); if (o) return o } return null }
    // the first of each that is standing somewhere
    const at = (name) => { const o = find(name); if (!o?.count) return null; const e = o.instanceMatrix.array; return { x: e[12], y: e[13], z: e[14], yaw: Math.atan2(e[8], e[10]) } }
    const [W, HH] = [480, 300]
    const sheet = document.createElement('canvas')
    sheet.width = W * 3
    sheet.height = HH * 3
    const g = sheet.getContext('2d')
    const taken = {}
    const look = (cell, name, p, [side, up, front], h) => {
      if (!p || taken[cell]) return
      taken[cell] = name
      const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)]
      H.pinCamera([p.x + side * c + front * s, p.y + up, p.z - side * s + front * c], [p.x, p.y + h, p.z])
      H.frameCost(1, false, H.filmClock())
      const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const k = Math.min(canvas.width / W, canvas.height / HH)
      g.drawImage(canvas, (canvas.width - W * k) / 2, (canvas.height - HH * k) / 2, W * k, HH * k, (cell % 3) * W, Math.floor(cell / 3) * HH, W - 2, HH - 2)
    }
    const rings = []
    find('medic-tents')?.traverse((o) => { if (o.name === 'medic-ring') { o.geometry.computeBoundingSphere(); const { x, y, z } = o.geometry.boundingSphere.center; rings.push({ x, y, z, yaw: 0 }) } })
    look(0, 'tent', rings[2], [2.8, 1.8, 4.2], 1.1)
    look(1, 'tent', rings[3], [-4, 2, -4], 1.1)
    look(2, 'tent', rings[1], [3.4, 1.9, -4.2], 1.1)
    // rams and wagons come only minutes later: one of each is stood beside the road for its picture
    const stand = (name, p, wheels) => {
      const o = find(name)
      if (!o) return null
      const spots = wheels || [[0, 0, 0]]
      spots.forEach(([x, y, z], i) => o.instanceMatrix.array.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x + x, p.y + y, p.z + z, 1], i * 16))
      o.instanceMatrix.needsUpdate = true
      Object.defineProperty(o, 'count', { configurable: true, get: () => spots.length, set() {} })
      return { ...p, yaw: 0 }
    }
    const by = (dx, dz) => { const x = rings[1].x + dx; const z = rings[1].z + dz; return { x, z, y: H.groundHere(x, z).h } }
    const [ram, wagon] = [by(5, -9), by(5, -17)]
    for (const name of ['ram-carriage', 'ram-log']) stand(name, ram)
    const r = 0.5
    for (const name of ['supply-bed', 'supply-cover']) stand(name, wagon)
    stand('supply-wheels', wagon, [[-1.02, r, 1.05], [1.02, r, 1.05], [-1.02, r, -1.05], [1.02, r, -1.05]])
    look(3, 'ram', { ...ram, yaw: 0 }, [3.4, 2, 5.4], 1.7)
    look(4, 'catapult', at('trebuchet-frame'), [4.4, 2.4, 5.4], 2.2)
    look(5, 'catapult', at('trebuchet-frame'), [-2.6, 1.5, 2.6], 1.4)
    look(6, 'stakes', at('field-stakes'), [2.2, 1.4, -2.8], 0.6)
    look(7, 'standard', at('field-standards'), [1.8, 3, -2.8], 3)
    if (find('supply-bed')) look(8, 'wagon', { ...wagon, yaw: 0 }, [3, 2.1, 4], 1.3)
    H.pinCamera(null)
    H.filmLook(false)
    // what is lit and still wears no sheet
    const bare = []
    let tris = 0
    for (const name of ['siege-engines', 'field-works', 'medic-tents', 'supply-wagons']) find(name)?.traverse((o) => {
      if (!o.isMesh || !o.material.isMeshStandardMaterial) return
      if (!o.material.map) bare.push(o.name)
      tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3
    })
    return { bare, tris, taken: Object.values(taken), sheet: sheet.toDataURL('image/jpeg', 0.92) }
  })
  say('everything built for the siege wears the sheet', !got.bare.length, got.bare.join(' '))
  if (SIDE === 'attack') say('one of each was seen', ['tent', 'ram', 'catapult', 'stakes', 'wagon'].every((k) => got.taken.includes(k)), got.taken.join(' '))
  const after = await page.evaluate(() => window.__bastions.programList().length)
  console.log(`${got.tris} triangles, one of each shape; ${first} programs as play began, ${after} after these looks`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  if (OUT) fs.writeFileSync(path.join(OUT, `works-${SIDE}-${OWN}-${FOE}.jpg`), Buffer.from(got.sheet.split(',')[1], 'base64'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
