// The loading screen's showcase film: each shot is one move of the real game, staged in one of its arenas, stepped and
// drawn frame by frame on the game's own clock (slow motion is a smaller step), under a film camera.
//   npm run build && OUT=<dir> node tools/shots/showcase.cjs [shot,shot...]     then tools/shots/showcase-cut.sh <dir>
// env: SIZE (1280x720), EVERY=n (only every nth frame, for a look), FROM / TO (frames), QUALITY (high), ROOT (dist)
// Pictures: <OUT>/<shot>/0000.jpg ... A shot that threw an error or lost its fighter says so and exits 1.
const { serve } = require('./combat-common.cjs')
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const [W, H] = (env.SIZE || '1280x720').split('x').map(Number)
const FPS = 30

const PLAIN = { mode: 'duel', map: 'ruined-plain' }

// A shot: where the fighter stands and faces, the foe `foe` m ahead, `lead` s let run before the camera rolls, what is
// pressed when (`do`: [seconds of play, action, value]), how fast the play runs (`speed`: [film second, rate] eased
// between), and the camera `cam`: [film second, [right, up, ahead] of the eye, [right, up, ahead] of what it looks at].
const SHOTS = {
  slam: {
    ...PLAIN, el: 'earth', against: 'fire', at: [3, -14], yaw: -0.97, foe: 7, time: 2.6,
    do: [[0, 'move', 'seismic-slam']], lead: 0.28,
    speed: [[0, 0.75], [0.5, 0.6], [0.9, 0.4], [1.5, 0.75], [2.6, 0.8]],
    cam: [[0, [2, 0.8, 3.7], [0, 1.3, 0]], [2.6, [3.6, 1.5, 6.4], [0.2, 0.9, 1.4]]],
  },
  fire: {
    ...PLAIN, el: 'fire', against: 'water', at: [11, 6], yaw: 1.0, foe: 9, time: 2.1,
    do: [[0, 'jump'], [0.3, 'jump']], lead: 0.2,
    speed: [[0, 0.8], [0.3, 0.45], [1.3, 0.4], [2.1, 0.8]],
    cam: [[0, [2.3, 0.6, -3.9], [0, 1.8, 0]], [2.1, [3.3, 1, -3.9], [0, 2.5, 0]]],
  },
  ice: {
    ...PLAIN, el: 'water', against: 'fire', at: [-9, 9], yaw: 0.5, foe: 8, time: 2.3,
    do: [[0, 'move', 'ice-wall']], lead: 0.42,
    speed: [[0, 0.8], [2.3, 0.7]],
    cam: [[0, [-2.6, 0.9, -3.0], [0.3, 1.4, 1.5]], [2.3, [-3.8, 1.2, -3.2], [0.3, 1.5, 2]]],
  },
  air: {
    ...PLAIN, el: 'air', against: 'fire', at: [-4, -13], yaw: 2.6, foe: 9, time: 2.1,
    do: [[0, 'jump'], [0.3, 'jump']], lead: 0.2,
    speed: [[0, 0.8], [0.3, 0.45], [1.3, 0.45], [2.1, 0.8]],
    cam: [[0, [-2.8, 0.8, -4.8], [0, 1.7, 0]], [2.1, [-4.2, 1.2, -4.2], [0, 2.4, 0]]],
  },
  lightning: {
    ...PLAIN, el: 'fire', against: 'water', at: [2, 13], yaw: 1.5, foe: 6.5, time: 2.1,
    do: [[0, 'move', 'fire-lightning']], lead: 1,
    speed: [[0, 0.5], [0.3, 0.25], [1.7, 0.25], [2.1, 0.5]],
    cam: [[0, [-2.7, 1.1, -2.6], [0, 1.4, 2.2]], [2.1, [-3.7, 1.3, -1.6], [0, 1.4, 2.8]]],
  },
  earth: {
    ...PLAIN, el: 'earth', against: 'fire', at: [8, 9], yaw: 1.0, foe: 9, time: 2.1,
    do: [[0, 'jump'], [0.3, 'jump']], lead: 0.2,
    speed: [[0, 0.8], [0.3, 0.45], [1.3, 0.45], [2.1, 0.8]],
    cam: [[0, [-2.6, 0.6, -4.1], [0, 1.8, 0]], [2.1, [-3.5, 1.1, -4.1], [0, 2.4, 0]]],
  },
  flip: {
    ...PLAIN, el: 'fire', against: 'water', at: [3, 14], yaw: 1.3, foe: 14, time: 2.1,
    do: [[0, 'stick', 1], [0, 'jump'], [0.3, 'jump'], [0.52, 'jump']], lead: 0.45,
    speed: [[0, 0.6], [0.3, 0.38], [1.6, 0.38], [2.1, 0.8]],
    cam: [[0, [-5.8, 1.1, 2.2], [0, 2.5, 1.7]], [2.1, [-5.8, 1.3, 7], [0, 2.3, 8]]],
  },
  water: {
    ...PLAIN, el: 'water', against: 'fire', at: [12, -4], yaw: 1.5, foe: 9, time: 2.1,
    do: [[0, 'jump'], [0.3, 'jump']], lead: 0.2,
    speed: [[0, 0.8], [0.3, 0.45], [1.3, 0.45], [2.1, 0.8]],
    cam: [[0, [2.4, 0.6, -4.1], [0, 1.8, 0]], [2.1, [3.4, 1, -4.1], [0, 2.4, 0]]],
  },
  wall: {
    ...PLAIN, el: 'fire', against: 'air', at: [9, 6], yaw: 1.13, foe: 7, time: 2.4,
    do: [[0, 'move', 'fire-wall']], lead: 0.3,
    speed: [[0, 0.9], [2.4, 0.8]],
    cam: [[0, [3.6, 0.9, -2.6], [0, 1.4, 1.2]], [2.4, [4.6, 1.2, -2.2], [0, 1.6, 1.6]]],
  },
}

const ease = (u) => u * u * (3 - 2 * u)
function at(keys, t, mix) {
  let i = 0
  while (i + 2 < keys.length && t >= keys[i + 1][0]) i++
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)]
  const u = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0
  return mix(a, b, keys.length > 2 ? u : ease(u))
}
const lerp = (a, b, u) => a + (b - a) * u

;(async () => {
  const names = (process.argv[2] || Object.keys(SHOTS).join(',')).split(',')
  const server = await serve(Number(env.PORT || 0))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let bad = 0
  for (const name of names) {
    const s = SHOTS[name]
    const dir = `${env.OUT}/${name}`
    fs.mkdirSync(dir, { recursive: true })
    const page = await (await browser.newContext({ viewport: { width: 320, height: 180 } })).newPage()
    page.setDefaultTimeout(600000) // (drawn in software)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false, shake: false }))
    })
    const B = (f, a) => page.evaluate(f, a)
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { polling: 200 })
    await B((s) => window.__bastions.startMode(s.el, { mode: s.mode, map: s.map, bender: 'element', teams: 'ffa', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: s.against, rounds: 3, standoff: false, dojo: null } }), s)
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.addStyleTag({ content: 'body > *:not(#view), body > * * { opacity: 0 !important }' })
    await B(async (q) => {
      const b = window.__bastions
      b.skipIntro()
      b.freezeSim(true)
      await new Promise((r) => { let i = 0; const f = () => (++i > 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) })
      b.skipIntro()
      b.stillFoes(900, true)
      for (let i = 0; i < 40 && (i < 6 || b.duelInfo().phase !== 'fight'); i++) b.advanceSim(0.25)
      b.filmLook(true)
      b.setQuality(q)
      b.stillFoes(900, true)
    }, env.QUALITY || 'high')
    await page.setViewportSize({ width: W, height: H })
    // on their marks
    const o = await B((s) => {
      const b = window.__bastions
      const mark = () => {
        b.warp(...s.at)
        b.warpFoe(s.at[0] + Math.sin(s.yaw) * s.foe, s.at[1] + Math.cos(s.yaw) * s.foe, true)
      }
      b.hold({ yaw: s.yaw })
      mark()
      b.playOut(1.5, 1 / 60)
      mark()
      b.setHealth(1)
      b.playOut(0.1, 1 / 60)
      return b.snapshot().player
    }, s)
    const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw)
    const world = ([r, u, f]) => [o.x + sn * f - cs * r, u, o.z + cs * f + sn * r]
    let play = 0
    let done = 0
    let stick = 0
    // play on by `dt` seconds of the game, pressing what is due
    const step = async (dt) => {
      const due = []
      while (done < s.do.length && s.do[done][0] <= play + 1e-6) due.push(s.do[done++])
      for (const d of due) if (d[1] === 'stick') stick = d[2]
      await B(([due, dt, yaw, stick]) => {
        const b = window.__bastions
        b.hold({ yaw, forward: stick })
        for (const [, what, v] of due) {
          if (what === 'move') b.trial2Force('me', v)
          else if (what !== 'stick') b.act(what)
        }
        b.setHealth(1)
        b.playOut(dt - 1e-6, dt)
      }, [due, dt, s.yaw, stick])
      play += dt
    }
    while (play < s.lead) await step(1 / 60)
    const n = Math.round(s.time * FPS)
    const every = Number(env.EVERY || 1)
    const t0 = Date.now()
    for (let i = 0; i < n; i++) {
      const t = i / FPS
      await B((c) => window.__bastions.pinCamera(...c), at(s.cam, t, (a, b, u) => [1, 2].map((k) => world(a[k].map((v, j) => lerp(v, b[k][j], u))))))
      await step(at(s.speed, t, (a, b, u) => lerp(a[1], b[1], u)) / FPS)
      if (i % every || i < Number(env.FROM || 0) || i > Number(env.TO || 1e9)) continue
      await B(() => { const b = window.__bastions; b.frameCost(1, false, b.filmClock()) })
      await page.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, quality: 95, type: 'jpeg' })
    }
    const end = await B(() => window.__bastions.snapshot().player)
    if (errors.length || !end) bad++
    console.log(name, `${n} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s`, JSON.stringify({ moved: [end.x - o.x, end.z - o.z].map((v) => +v.toFixed(1)), errors: errors.slice(0, 3) }))
    await page.context().close()
  }
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
