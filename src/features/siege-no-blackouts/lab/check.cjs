// Black screens in a siege, in the built game (`npm run build` first): PASS / FAIL, about two minutes, most of it the game
// loading. Looks at the medic tents from places in the plane of one of their sides, where a sliver gives a broken pixel, and
// then at a triangle that is broken on purpose.
//   node src/features/siege-no-blackouts/lab/check.cjs
// env: ROOT=dist (a build from before fails, as it should), OWN=flame FOE=stone, QUALITY=medium, SIZE=844x390, N=60 (views), SEED=11,
// OUT=<folder> for pictures of the known place and of the broken triangle
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', QUALITY = 'medium', SIZE = '844x390', N = '60', SEED = '11', OUT, ROOT = 'dist' } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }
/** A place found two thirds black in Flame's attack on Stone, on Medium at 844x390, before there was a guard. */
const KNOWN = [[1.433696, 2.06675, -132.844058], [-9.41665, 2.06675, -122.132322]]

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await (await browser.newContext({ viewport: { width: 211, height: 98 }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/siege-no-blackouts|THREE.WebGLProgram|THREE.WebGLShader/.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the tents are found)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** One frame from there: how much of it is black, its mean brightness, and the picture if asked for. */
    window.__look = (from, to, keep) => {
      const H = window.__bastions
      H.pinCamera(from, to)
      H.frameCost(1, false)
      const all = [...document.querySelectorAll('canvas')]
      const big = all.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a))
      const t = (window.__small ??= Object.assign(document.createElement('canvas'), { width: 64, height: 64 }))
      const g = t.getContext('2d', { willReadFrequently: true })
      g.drawImage(big, 0, 0, 64, 64)
      const d = g.getImageData(0, 0, 64, 64).data
      let black = 0
      let sum = 0
      for (let k = 0; k < d.length; k += 4) {
        const l = d[k] + d[k + 1] + d[k + 2]
        sum += l
        if (l < 9) black++
      }
      return { black: black / 4096, mean: sum / 4096 / 3, pic: keep ? big.toDataURL('image/jpeg', 0.9) : '' }
    }
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  const save = (name, pic) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(pic.split(',')[1], 'base64'))
  }
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([e, f]) => void window.__bastions.startSiege('attacker', e, f), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo()?.cut && !window.__bastions.loadInfo().up, null, { polling: 200 })
  while (await B(() => document.body.dataset.state === 'intro')) await B(async () => { window.__bastions.siegeSkip(); await new Promise((r) => requestAnimationFrame(r)) })
  await B(() => { window.__bastions.freezeSim(true); window.__bastions.filmLook(true) })
  await page.setViewportSize({ width, height })
  await B(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

  const known = await B(([a, b, k]) => window.__look(a, b, k), [...KNOWN, !!OUT])
  save('known', known.pic)
  ok('the place known to have gone black', known.black < 0.02, `${Math.round(known.black * 100)}% black, brightness ${known.mean.toFixed(1)}`)

  const swept = await B(([n, seed]) => {
    const tris = []
    for (const s of window.__scenes) s.traverse((m) => {
      if (!/^medic-tents-/.test(m.name)) return
      const p = m.geometry.attributes.position
      const ix = m.geometry.index
      m.updateWorldMatrix(true, false)
      for (let i = 0; i < (ix ? ix.count : p.count); i += 3) tris.push([0, 1, 2].map((k) => m.position.clone().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.matrixWorld)))
    })
    let s = seed
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    const out = []
    while (out.length < n) {
      const [a, b, c] = tris[Math.floor(rnd() * tris.length)]
      const u = b.clone().sub(a)
      const v = c.clone().sub(a)
      if (u.clone().cross(v).length() < 0.01) continue
      const q = rnd() * Math.PI * 2
      const d = u.normalize().multiplyScalar(Math.cos(q)).add(v.normalize().multiplyScalar(Math.sin(q)))
      if (d.length() < 0.1) continue
      const to = a.clone().add(b).add(c).divideScalar(3)
      const from = to.clone().add(d.normalize().multiplyScalar(5 + rnd() * 12))
      if (from.y < 1.2 || from.y > 6) continue
      const at = [from.toArray(), to.toArray()]
      let lost = window.__look(...at).black
      // (a camera inside a soldier sees little too: only what the bloom and the sun shafts took is a blackout)
      if (lost > 0.05) {
        for (const p of ['bloom', 'sunShafts']) window.__bastions.passOn(p, false)
        lost -= window.__look(...at).black
        for (const p of ['bloom', 'sunShafts']) window.__bastions.passOn(p, true)
      }
      out.push(lost)
    }
    return out
  }, [+N, +SEED])
  ok(`${N} places in the plane of a tent's side`, swept.every((b) => b < 0.05), `${swept.filter((b) => b >= 0.05).length} black ${swept.filter((b) => b >= 0.05).map((b) => `${Math.round(b * 100)}%`).join(' ')}`)

  // a triangle the size of a hand, 6 m off, whose every pixel is no number; and the same view without it
  const [without, broken, endless] = await B((keep) => {
    const from = [-20, 3, -100]
    const to = [0, 2, -80]
    const scene = window.__scenes.find((s) => { let has = false; s.traverse((o) => { has ||= /^medic-tents-/.test(o.name) }); return has })
    let mesh = null
    scene.traverse((o) => { if (!mesh && o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.material?.isMeshBasicMaterial) mesh = o })
    const geo = new mesh.geometry.constructor()
    const Attr = Object.getPrototypeOf(mesh.geometry.attributes.position.constructor).name === 'BufferAttribute' ? Object.getPrototypeOf(mesh.geometry.attributes.position.constructor) : mesh.geometry.attributes.position.constructor
    geo.setAttribute('position', new Attr(new Float32Array([0, 0, 0, 0.1, 0, -0.1, 0, 0.1, 0]), 3))
    const look = (value) => {
      const mat = new mesh.material.constructor({ side: 2, fog: false })
      mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace(/\}\s*$/, `gl_FragColor = vec4(${value}); }`) }
      mat.customProgramCacheKey = () => `enb-lab-${value}`
      const o = new mesh.constructor(geo, mat)
      o.position.set(-16, 2.8, -96)
      o.frustumCulled = false
      if (value) scene.add(o)
      const r = window.__look(from, to, keep)
      scene.remove(o)
      return r
    }
    return [look(''), look('uintBitsToFloat(0x7fc00000u)'), look('uintBitsToFloat(0x7f800000u)')]
  }, !!OUT)
  save('without', without.pic)
  save('broken', broken.pic)
  ok('a broken triangle in the picture', broken.black < without.black + 0.02 && Math.abs(broken.mean - without.mean) < 2, `brightness ${without.mean.toFixed(1)} without it, ${broken.mean.toFixed(1)} with it, ${Math.round(broken.black * 100)}% black`)
  ok('one that is endlessly bright', endless.black < without.black + 0.02 && Math.abs(endless.mean - without.mean) < 2, `brightness ${endless.mean.toFixed(1)}, ${Math.round(endless.black * 100)}% black`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
