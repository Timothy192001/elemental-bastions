// The upright phone's camera and Air's flat glide, in the real game (run `npm run build` first). Each check says PASS or FAIL.
//   node tools/shots/portrait-glide.cjs        WHAT=frame,glide   MODES=siege,trial2   SIZES=390x844,844x390,1280x800
//   SHOTS=<folder>  the pictures   QUALITY=medium   PORT (47496)   ROOT (dist)
//   NOFORGE=1  without character-forge's bodies: the samurai on the mixer take the same pose another way
//   frame: where the player's middle stands in the picture (0..1 from the left / the top) while they stand, run every way,
//          jump and fly, on each screen; on an upright one it has to stay in the middle.
//   glide: how flat the body lies, how fast it sinks, the roll into turns, and upright again on the ground.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg' }
const what = (env.WHAT || 'frame,glide').split(',')
const modes = (env.MODES || 'siege,trial2').split(',')
const sizes = (env.SIZES || '390x844,844x390,1280x800').split(',')
let bad = 0
const say = (who, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${who} ${note}`) }

async function open(browser, port, size, mode, el) {
  const [width, height] = size.split('x').map(Number)
  const phone = Math.min(width, height) < 500
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone, deviceScaleFactor: phone ? 2 : 1 })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => say(`${size} ${mode} no page error`, false, e.message))
  await page.addInitScript(([q]) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false })) } catch {} }, [env.QUALITY || 'medium'])
  await page.goto(`http://127.0.0.1:${port}/`, { timeout: 180000 })
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((m) => window.__bastions.menuMode(m), mode)
  await page.waitForSelector('.ebq-start', { timeout: 60000 })
  await B((k) => { document.querySelector(`[data-key="side:${k}"]`)?.click(); document.querySelector('.ebq-start').click() }, el)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
  await B(() => { const G = window.__bastions; G.skipIntro(); G.freezeSim(true) })
  await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  await B((duel) => { const G = window.__bastions; G.advanceSim(0.1); G.skipIntro(); if (duel) G.trial2Hold(true); G.hold({}); G.advanceSim(4); G.filmLook(true) }, mode === 'trial2')
  const go = (s, o = {}) => B(([s, o]) => {
    const G = window.__bastions
    G.hold(o)
    G.playOut(s - 1e-4, 1 / 60)
    const p = G.snapshot().player
    return { x: p.x, z: p.z, y: p.y, yaw: p.yaw, flying: p.flying, grounded: p.grounded, at: G.playerOnPage?.(), body: G.flipInfo() }
  }, [s, o])
  const pic = async (name) => {
    if (!env.SHOTS) return
    fs.mkdirSync(env.SHOTS, { recursive: true })
    await B(() => { const G = window.__bastions; G.frameCost(1, false, G.filmClock()) })
    await page.screenshot({ path: path.join(env.SHOTS, `${name}.jpg`), quality: 88, timeout: 180000 })
  }
  return { ctx, page, B, go, pic }
}

async function takeOff({ B, go }, stick) {
  await B(() => window.__bastions.act('jump'))
  await go(0.3, stick)
  await B(() => window.__bastions.act('jump'))
  return go(0.3, { ...stick, jump: true })
}

async function frame(browser, port, size, mode) {
  const G = await open(browser, port, size, mode, 'air')
  const [w, h] = size.split('x').map(Number)
  const tall = h > w
  const who = `${size} ${mode}`
  const seen = []
  const look = async (name, seconds, stick) => {
    let r
    for (let t = 0; t < seconds; t += 0.1) { r = await G.go(0.1, stick); if (r.at) seen.push({ name, ...r.at }) }
    await G.pic(`${size}-${mode}-${name}`)
    return r
  }
  await look('stand', 0.6, {})
  await look('forward', 1, { forward: 1, strafe: 0 })
  await look('right', 1, { forward: 0, strafe: 1 })
  await look('left', 1, { forward: 0, strafe: -1 })
  await look('back', 0.7, { forward: -1, strafe: 0 })
  await takeOff(G, { forward: 1, strafe: 0 })
  await look('glide', 1, { forward: 1, strafe: 0, jump: true })
  await look('glide-turn', 0.5, { forward: 0.6, strafe: 0.8, jump: true })
  if (seen.length) {
    const xs = seen.map((s) => s.x)
    const ys = seen.map((s) => s.y)
    const r = (n) => n.toFixed(3)
    const note = `across ${r(Math.min(...xs))}..${r(Math.max(...xs))}, down ${r(Math.min(...ys))}..${r(Math.max(...ys))}`
    say(`${who} the player in the picture`, !tall || (Math.min(...xs) > 0.46 && Math.max(...xs) < 0.54 && Math.min(...ys) > 0.3 && Math.max(...ys) < 0.62), note)
    if (env.VERBOSE) for (const n of new Set(seen.map((s) => s.name))) { const q = seen.filter((s) => s.name === n).pop(); console.log(`   ${n} ${r(q.x)} ${r(q.y)}`) }
  }
  await G.ctx.close()
}

async function glide(browser, port, mode) {
  const G = await open(browser, port, env.GSIZE || '1000x640', mode, 'air')
  await G.page.addStyleTag({ content: '#hud,.ebf-pause-btn,#touch,#topbar,#vitals,.ebe-base,body [class^="ebe-"],body [class*=" ebe-"],.ebm-root{visibility:hidden!important}' })
  const { B, go, pic } = G
  await B((duel) => { const G = window.__bastions; G.hold({}); G.advanceSim(2); if (duel) { G.warp(0, -14); G.warpFoe(8, 18) } G.hold({ yaw: 0 }); G.advanceSim(0.5) }, mode === 'trial2')
  const ahead = { forward: 1, strafe: 0 }
  const cam = async (side, up, back) => {
    if (!env.SHOTS) return
    const p = await go(1 / 60, env.STICK ? JSON.parse(env.STICK) : { ...G.stick, jump: G.stick.jump })
    const g = await B(([x, z]) => window.__bastions.groundHere(x, z).h, [p.x, p.z])
    const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)]
    await B((a) => window.__bastions.pinCamera(...a), [[p.x - c * side - s * back, g + p.y + 1 + up, p.z + s * side - c * back], [p.x, g + p.y + 0.9, p.z]])
  }
  const shot = async (name, side = 4, up = 0.5, back = -1.2) => { await cam(side, up, back); await pic(`glide-${mode}-${name}`); await B(() => window.__bastions.pinCamera(null)) }
  G.stick = ahead
  const run = await go(0.5, ahead)
  await B(() => window.__bastions.act('jump'))
  await go(0.3, ahead)
  await B(() => window.__bastions.act('jump'))
  G.stick = { ...ahead, jump: true }
  const pitch = []
  const row = []
  for (let i = 0; i < 12; i++) {
    const r = await go(0.08, G.stick)
    pitch.push(r.body.pitch)
    row.push(`${r.body.pitch}${r.flying ? '' : '-'}`)
    if ([5].includes(i)) await shot(`enter-${i}`)
  }
  let a = await go(0.3, G.stick)
  say(`${mode} lies flat`, a.flying && a.body.pitch > 0.88, `pitch ${a.body.pitch} (1 = level); on the way in ${row.join(' ')}`)
  await shot('side', 3.2, 0.25, -0.9)
  await shot('front', 1.6, 0.1, -4)
  await shot('behind', 1.6, 1.3, 3.2)
  a = await go(0.02, G.stick)
  const b = await go(0.4, G.stick)
  const sink = (a.y - b.y) / 0.4
  say(`${mode} sinks gently`, b.flying && sink > 0.2 && sink < 1.3, `${sink.toFixed(2)} m/s down, ${(Math.hypot(b.x - a.x, b.z - a.z) / 0.4).toFixed(1)} m/s along`)
  G.stick = { forward: 0.2, strafe: 1, jump: true }
  const t = await go(0.3, G.stick)
  say(`${mode} rolls into the turn`, Math.abs(t.body.bank ?? 0) > 0.08, `bank ${t.body.bank}`)
  await shot('turn', 0.4, 0.8, 3.4)
  // down again: upright by the time the feet are on the ground
  G.stick = { ...ahead, jump: true }
  let r = t
  const last = []
  for (let i = 0; i < 400 && !r.grounded; i++) { r = await go(1 / 60, G.stick); last.push(r.body.pitch) }
  await shot('land')
  const l = await go(0.25, ahead)
  // (a run leans too: upright is none of the glide left, and no further over than before the jump)
  say(`${mode} lands upright`, r.grounded && r.body.flat < 0.3 && l.body.flat < 0.02 && Math.abs(l.body.pitch) < run.body.pitch + 0.15, `on the way down ${last.filter((_, i) => i % 8 === 0).slice(-10).join(' ')}; glide left on the ground ${r.body.flat} -> ${l.body.flat}; leans ${l.body.pitch}, the run before ${run.body.pitch}`)
  const jolt = last.slice(1).reduce((m, v, i) => Math.max(m, Math.abs(v - last[i])), 0)
  say(`${mode} no jolt on the way down`, jolt < 0.16, jolt.toFixed(3))
  // from low down the flight itself meets the ground: the body has stood up by then
  await go(0.8, { forward: -1, strafe: 0 })
  await go(2, {}) // (the meter fills again)
  await B(() => window.__bastions.act('jump'))
  let off = 0 // how high the feet were when the flight let go
  let now = await go(0.5, G.stick)
  const flew = now.flying
  let flattest = 0
  for (let i = 0; i < 600 && !now.grounded; i++) { now = await go(1 / 60, G.stick); if (now.flying) off = now.y; flattest = Math.max(flattest, now.body.flat) }
  say(`${mode} glides down to the ground and stands`, flew && off < 0.5 && flattest > 0.95 && now.body.flat < 0.05, `flat ${flattest}, at the touch ${now.body.flat}, the flight let go at ${off.toFixed(2)} m`)
  await G.ctx.close()
}

;(async () => {
  if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error('no build: run npm run build first')
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if ((env.NOFORGE && req.url.includes('/models/forge/')) || !file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  const port = Number(env.PORT || 47496)
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  if (what.includes('frame')) for (const s of sizes) for (const m of modes) await frame(browser, port, s, m).catch((e) => say(`${s} ${m} ran to the end`, false, e.message.slice(0, 400)))
  if (what.includes('glide')) for (const m of modes) await glide(browser, port, m).catch((e) => say(`glide ${m} ran to the end`, false, e.message.slice(0, 400)))
  await browser.close()
  server.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})()
