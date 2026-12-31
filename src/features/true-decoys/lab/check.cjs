// A fighter who slips out of a combo, and one who dodges perfectly, in the built game (npm run build first). PASS / FAIL that what
// they leave behind is their own body where it was, in its pose; pictures of it at eight ages. About a minute.
//   EL=earth OUT=<folder> node src/features/true-decoys/lab/check.cjs
// env: EL=fire|water|earth|air, SIZE=844x390 (the page's picture), OUT, ROOT=<folder> (dist; a build from before shows what it
// was, and fails). No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'earth', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const faction = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }[EL]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${EL}:`, what, more) }
const save = (n, url) => OUT && url && fs.writeFileSync(path.join(OUT, `${EL}-${n}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
;(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const drawn = (o) => { for (let a = o; a; a = a.parent) if (!a.visible) return false; return true }
    const all = (is) => { const out = []; for (const s of scenes) s.traverse((o) => { if (is(o) && drawn(o)) out.push(o) }); return out }
    const lab = (window.lab = {
      canvas: () => [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0],
      draw() { const H = window.__bastions; H.frameCost(1, false, H.filmClock()) },
      programs: () => window.__bastions.programList().filter((p) => p.includes('eb-true-decoy')).length,
      /** The plain shapes they used to be. */
      capsules: () => all((o) => o.isMesh && o.geometry.type === 'CapsuleGeometry' && o.geometry.parameters.radius === 0.3 && o.geometry.parameters.length === 0.9).length,
      decoys: () => all((o) => o.isGroup && /^true-decoy-/.test(o.name)),
      /** Both fighters well, face to face, `apart` m from each other. */
      ready(apart) {
        const H = window.__bastions
        H.filmLook(true)
        H.pinCamera(null)
        H.duelHeal()
        H.warp(0, 9)
        H.warpFoe(0, 9 + apart)
        H.stillFoes(999, true)
        H.hold({ yaw: 0 })
        H.playOut(1.2, 1 / 30)
      },
      /** Where the bones say the player's head is, in the matrices the body is drawn with. */
      head(x, z) {
        let best = null
        for (const m of all((o) => o.isSkinnedMesh && o.name === 'Skin')) {
          const e = m.matrixWorld.elements
          const d = Math.hypot(e[12] - x, e[14] - z)
          if (!best || d < best.d) best = { d, m }
        }
        const { bones, boneInverses } = best.m.skeleton
        const i = bones.findIndex((b) => b.name === 'Head')
        return { i, at: bones[i].matrixWorld.clone().multiply(boneInverses[i]).elements.slice() }
      },
    })
    window.__slip = async (film) => {
      const H = window.__bastions
      lab.ready(2.2)
      H.hurtPlayer(4, 0)
      H.playOut(0.1, 1 / 30)
      const at = H.snapshot().player
      H.pinCamera([at.x + 2.7, 1.15, at.z - 1.4], [at.x + 0.05, 0.85, at.z])
      lab.draw()
      lab.draw()
      const head = lab.head(at.x, at.z)
      const before = lab.programs()
      H.act('dodge')
      H.playOut(1 / 60, 1 / 60)
      lab.draw()
      const now = H.snapshot().player
      const [own] = lab.decoys()
      const got = { moved: Math.hypot(now.x - at.x, now.z - at.z), capsules: lab.capsules(), before, after: lab.programs(), name: own?.name, parts: 0, off: 9, strip: '' }
      if (own) {
        const parts = own.children.filter((m) => m.visible)
        got.parts = parts.length
        const bones = parts[0].skeleton.boneMatrices
        got.off = Math.max(...head.at.map((v, k) => Math.abs(v - bones[head.i * 16 + k])))
      }
      if (film) {
        const c = lab.canvas()
        const w = 360
        const ages = own ? [0, 0.2, 0.35, 0.48, 0.6, 0.72, 0.84, 0.94] : [0]
        const sheet = document.createElement('canvas')
        sheet.width = w * ages.length
        sheet.height = w
        H.playOut(0.5, 1 / 30)
        ages.forEach((k, i) => {
          if (own) {
            const { material } = own.children[0]
            material.userData.k.value = k
            for (const m of own.children) m.castShadow = k < 0.26 && /earth|fire/.test(own.name)
          }
          lab.draw()
          const side = Math.min(c.width, c.height)
          sheet.getContext('2d').drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, i * w, 0, w, w)
        })
        got.strip = sheet.toDataURL('image/jpeg', 0.92)
      }
      H.pinCamera(null)
      return got
    }
    /** A dummy strikes on a known beat, and the hero dodges a little later each time until it is perfect. */
    window.__perfect = (foe) => {
      const H = window.__bastions
      for (let at = 1.1; at < 1.6; at += 0.05) {
        lab.ready(20)
        H.advanceSim(1.2, 1 / 60)
        H.warp(0, 9)
        H.warpFoe(0, 29)
        H.spawnDummy(foe, 'attack2s', 2.2, 2000)
        H.stillFoes(0)
        H.press('dodge', at)
        for (let i = 0; i < 120; i++) {
          H.advanceSim(1 / 60, 1 / 60)
          if (!lab.capsules() && !lab.decoys().some((d) => d.name.endsWith('ghost'))) continue
          const p = H.snapshot().player
          H.playOut(0.12, 1 / 60)
          H.pinCamera([p.x + 2.7, 1.15, p.z - 1.4], [p.x + 0.05, 0.85, p.z])
          lab.draw()
          lab.draw()
          return { at: +at.toFixed(2), capsules: lab.capsules(), names: lab.decoys().map((d) => d.name), picture: lab.canvas().toDataURL('image/jpeg', 0.92) }
        }
      }
      return null
    }
  }, faction)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B((el) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'earth' ? 'fire' : 'earth', rounds: 3, standoff: false, dojo: null } }), EL)
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
  })
  await page.setViewportSize({ width: 420, height: 420 })
  const slip = await B((f) => window.__slip(f), !!OUT)
  save('strip', slip.strip)
  say('the hero slipped away', slip.moved > 2, `${slip.moved.toFixed(1)} m`)
  say('no capsule stands in their place', !slip.capsules)
  say('their own body does', slip.name === `true-decoy-${EL}` && slip.parts >= 8, `${slip.name ?? 'nothing'}, ${slip.parts} pieces`)
  say('in the pose they were in', slip.off < 0.12, `the head is off by ${slip.off.toFixed(3)}`)
  say('its shader was there before the fight', slip.before === 1 && slip.after === 1, `${slip.before}, then ${slip.after}`)
  if (OUT) {
    // (from the game's own camera: they have slipped behind their opponent and look back)
    await page.setViewportSize({ width, height })
    await B(() => {
      const H = window.__bastions
      window.lab.ready(2.2)
      H.hurtPlayer(4, 0)
      H.playOut(0.1, 1 / 30)
      const was = H.snapshot().player
      H.act('dodge')
      H.playOut(1 / 60, 1 / 60)
      const now = H.snapshot().player
      H.hold({ yaw: Math.atan2(was.x - now.x, was.z - now.z) })
      H.playOut(0.7, 1 / 60)
      window.lab.draw()
      window.lab.draw()
    })
    await page.screenshot({ path: path.join(OUT, `${EL}-page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  // (small again: these are the game's own frames, by which its second runs out)
  await page.setViewportSize({ width: 200, height: 120 })
  const gone = await B(async () => {
    const H = window.__bastions
    H.filmLook(false)
    const from = performance.now()
    while ((window.lab.decoys().length || window.lab.capsules()) && performance.now() - from < 15000) await new Promise((r) => requestAnimationFrame(r))
    H.filmLook(true)
    return !window.lab.decoys().length && !window.lab.capsules()
  })
  say('it is gone when its second is over', gone)
  await page.setViewportSize({ width: 420, height: 420 })
  const perfect = await B((foe) => window.__perfect(foe), EL === 'earth' ? 'fire' : 'earth')
  save('perfect', perfect?.picture)
  say('a perfect dodge leaves an after-image of the body', !!perfect && !perfect.capsules && perfect.names.includes('true-decoy-ghost'), perfect ? `dodged at ${perfect.at} s` : 'no dodge was perfect')
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
