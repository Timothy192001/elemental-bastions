// Faces up close in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a half, nearly all of
// it the game loading; run two at once, not more. The same head is looked at with the feature switched off and on.
// env: WHERE=base|siege (a match: its numbers are only told), OWN=gale, FOE=stone (whose land), TIME=midday (base), SIZE=844x390, OUT=<folder> for pictures, ROOT=dist
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { WHERE = 'base', OWN = 'gale', FOE = 'stone', TIME = 'midday', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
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
let bad = 0
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

/** In the page: whose head, where, and the switch. three.js tells `__THREE_DEVTOOLS__` of each scene and renderer it makes. */
function helpers() {
  const seen = []
  const tools = (window.__THREE_DEVTOOLS__ = new EventTarget())
  tools.addEventListener('observe', (e) => seen.push(e.detail))
  const heroes = (inBase) => {
    const out = []
    for (const s of seen) if (s.isScene) s.traverse((o) => {
      if (!o.isSkinnedMesh || !o.material.userData?.heroSkin) return
      let top = o
      while (top.parent !== s && !/^base-hero/.test(top.name) && top.parent) top = top.parent
      if (/^base-hero/.test(top.name) !== inBase) return
      const eyes = o.parent.getObjectByName('Eyes')
      const head = o.skeleton.getBoneByName('Head') ?? o.skeleton.bones.find((b) => /^head$/i.test(b.name))
      out.push({ skin: o, eyes, head, top })
    })
    return out
  }
  window.__face = {
    find(inBase, x, z) {
      const at = (h) => Math.hypot(h.head.matrixWorld.elements[12] - x, h.head.matrixWorld.elements[14] - z)
      const h = heroes(inBase).filter((h) => h.head).sort((a, b) => at(a) - at(b))[0]
      if (!h) return null
      this.hero = h
      const e = h.head.matrixWorld.elements
      return [e[12], e[13], e[14]]
    },
    /** 'skin' or 'eyes' is not drawn: what the picture then lacks is exactly theirs (visible itself is the level of detail's) */
    hide(part) {
      this.hero.skin.material.colorWrite = part !== 'skin'
      this.hero.eyes.material.colorWrite = part !== 'eyes'
    },
    switch(v) {
      let n = 0
      for (const h of [...heroes(true), ...heroes(false)]) for (const m of [h.skin.material, h.eyes?.material]) for (const r of seen) {
        const u = m && r.isWebGLRenderer !== false && r.properties?.get?.(m).uniforms?.uNaturalFace
        if (u) { u.value = v; n++ }
      }
      return n
    },
    programs: () => seen.filter((r) => r.info?.programs).flatMap((r) => r.info.programs.map((p) => p.cacheKey)).filter((k) => /natural-faces/.test(k)),
  }
}

/** In the page, for the picture before and now, on the very same pixels: how much redder the reddest twentieth of the skin is
 *  than its middle, and how bright the eyes are beside the skin. */
async function read({ shots, noSkin, noEyes }) {
  const pixels = async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const k = document.createElement('canvas')
    k.width = img.width
    k.height = img.height
    const g = k.getContext('2d')
    g.drawImage(img, 0, 0)
    return g.getImageData(0, 0, k.width, k.height)
  }
  const [old, now, s, e] = await Promise.all([...shots, noSkin, noEyes].map(pixels))
  const [w, h] = [old.width, old.height]
  const lin = (v) => Math.pow(v / 255, 2.2)
  const far = (q, i) => Math.abs(old.data[i] - q.data[i]) + Math.abs(old.data[i + 1] - q.data[i + 1]) + Math.abs(old.data[i + 2] - q.data[i + 2])
  const skin = []
  const eyes = []
  // (the skin from the eyes to the mouth: a throat has the robe's colour on it, a hairline the hair's)
  for (let y = Math.round(h * 0.25); y < h * 0.72; y++) for (let x = Math.round(w / 2 - h * 0.22); x < w / 2 + h * 0.22; x++) {
    const i = (y * w + x) * 4
    // (the eyes lie well inside the head: what changed elsewhere is a leaf, a bird)
    const mid = Math.abs(x - w / 2) < h * 0.17 && y > h * 0.3 && y < h * 0.7
    if (mid && far(e, i) > 45 && far(s, i) < 24) eyes.push(i)
    else if (y > h * 0.5 && Math.abs(x - w / 2) < h * 0.16 && far(s, i) > 24) skin.push(i)
  }
  return [old, now].map(({ data }) => {
    const light = (i) => 0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2])
    const mean = (of) => of.reduce((k, i) => k + light(i), 0) / of.length
    const red = skin.filter((i) => lin(data[i]) > 0.015).map((i) => lin(data[i]) / Math.max((lin(data[i + 1]) + lin(data[i + 2])) / 2, 1e-3)).sort((p, q) => p - q)
    return { skin: skin.length, eyes: eyes.length, red: red[Math.floor(red.length * 0.95)] / red[Math.floor(red.length * 0.5)], bright: mean(eyes) / mean(skin) }
  })
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  await page.addInitScript(helpers)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const base = WHERE === 'base'
  if (base) {
    await B((t) => window.__bastions.openCity(undefined, { quality: 'medium', time: t }), TIME)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => { const b = window.__bastions; b.cityHold(true); b.cityWarp(0, 17, Math.PI); b.cityRun(1.5, true) })
  } else {
    await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [OWN, FOE])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    await B(() => { window.__bastions.filmLook(true); window.__bastions.playOut(0.06, 0.03) })
  }
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  await page.setViewportSize({ width, height })
  const draw = () => base
    ? B(() => new Promise((go) => { window.__bastions.cityRun(0.001, true); let k = 2; const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }))
    : B(() => { window.__bastions.frameCost(1, false) })
  await draw()
  const me = await B((base) => (base ? window.__bastions.cityInfo().at : window.__bastions.snapshot().player), base)
  const made = (await B(() => window.__face.programs())).length
  ok('its shaders are made', made >= 2, `${made}`)
  const sum = { 0: { red: 0, bright: 0 }, 1: { red: 0, bright: 0 } }
  const extra = []
  const shoot = async () => { await draw(); return 'data:image/png;base64,' + (await page.screenshot({ type: 'png' })).toString('base64') }
  // from both sides of the face, half a metre off
  for (const [name, a] of [['left', 0.35], ['right', -0.55]]) {
    let r
    // (again a moment later if they blink just now)
    for (let tries = 0; tries < 4; tries++) {
      if (tries) await B((b) => { if (b) window.__bastions.cityRun(0.3, true); else window.__bastions.playOut(0.3, 0.05) }, base)
      const [x, y, z] = await B(([b, x, z]) => window.__face.find(b, x, z), [base, me.x, me.z])
      const from = [x + Math.sin(me.yaw + a) * 0.5, y + 0.1, z + Math.cos(me.yaw + a) * 0.5]
      await B(([b, f, t]) => (b ? window.__bastions.cityView(f, t) : window.__bastions.pinCamera(f, t)), [base, from, [x, y + (base ? 0 : 0.08), z]])
      await draw()
      if (!(await B(() => window.__face.switch(0)))) { ok('the switch is found', false); process.exit(1) }
      const without = {}
      for (const p of ['skin', 'eyes']) { await B((p) => window.__face.hide(p), p); without[p] = await shoot() }
      await B(() => window.__face.hide(null))
      const shots = [await shoot()]
      // (at home another fighter may be made ready just now: the hero's own have the portrait layer in them)
      const had = await B(() => window.__face.programs())
      await B(() => window.__face.switch(1))
      shots.push(await shoot())
      extra.push(...(await B(() => window.__face.programs())).filter((k) => !had.includes(k) && (!base || /astra-portrait/.test(k))))
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true })
        shots.forEach((s, v) => fs.writeFileSync(path.join(OUT, `${WHERE}-${OWN}-${base ? TIME : FOE}-${name}-${v}.png`), Buffer.from(s.split(',')[1], 'base64')))
      }
      r = await B(read, { shots, noSkin: without.skin, noEyes: without.eyes })
      if (r[0].eyes > 40) break
    }
    r.forEach((k, v) => {
      sum[v].red += k.red / 2
      sum[v].bright += k.bright / 2
      console.log(`     ${name} ${v ? 'now   ' : 'before'}: the reddest skin is ${k.red.toFixed(2)} x as red as the middle, the eyes ${k.bright.toFixed(2)} x as bright as the skin (${k.skin} and ${k.eyes} pixels)`)
    })
  }
  const told = (k) => `${sum[1][k].toFixed(2)} (was ${sum[0][k].toFixed(2)})`
  // (a siege's sun and sky are strongly coloured themselves, and eyes are left alone there: only looked at)
  if (!base) console.log(`     red ${told('red')}`)
  if (base) ok('no cheek or ear is far redder than the face', sum[1].red < 1.8 && sum[1].red <= sum[0].red + 0.02, told('red'))
  if (base) ok('no eye glows', sum[1].bright < sum[0].bright * 0.8, told('bright'))
  ok('switching it makes no shader', !extra.length, extra.map((k) => k.slice(-160)).join(' || '))
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
