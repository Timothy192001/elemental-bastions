// How much ground a stride covers, seen and measured: the hero at home (the real walker, camera and body of the Base) and
// the player of a match, each at a walk, a jog and a sprint, on a floor with a line every metre. The same is made from an
// earlier commit (b00c9e1d, the last build before the stride was shortened) and laid beside it.
//   node tools/shots/loco-stride.cjs                 this tree beside b00c9e1d, about a minute
// Out come, in OUT (shots/loco-stride):
//   side.jpg, rear.jpg   a filmstrip a case, now and before: the same eight moments, counted from the right knee's pass
//   track.jpg            a camera that stands still: the figure at the same point of each stride, so the gaps are the strides
//   compare.mp4 / .gif   before (left) and now (right), from the side and from the player's own camera
//   report.md / .json    the numbers of each case (`gauge` below; tests/loco-ground-per-stride.vitest.ts holds them in CI)
// A change to the stride is not good because tests pass: from the side it has to cover as much ground a stride as before.
// env: BODY (fire; water, earth, air, stone), AGAINST (b00c9e1d; a commit, or - for this tree alone), OUT, VIDEO=0
// It starts its own two dev servers (free ports) and takes the earlier tree from git into a folder of its own.
/** The joints a stride is measured by. */
const JOINTS = ['pelvis', 'neck_01', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'ball_l', 'ball_r']
/** A foot carries weight while its ball is no higher than this over where it is in standing (m), and goes ahead at less
 *  than half the body's speed: one that swings low over the ground goes faster than the body, and is no slide. */
const DOWN = 0.02
const DEG = 180 / Math.PI

/** What a stride does, from at least two seconds of steady running along +Z. `frames`: per tick the joints in the world,
 *  `{ pelvis: [x, y, z], ... }`; `v` m/s; `ball`: how high the ball of the foot is while the figure stands (m). */
function gauge(frames, v, ball, dt = 1 / 60) {
  const all = (f) => frames.map(f)
  // a cycle: from one time the right knee passes the left to the next, told between ticks
  const lead = all((f) => f.calf_r[2] - f.calf_l[2])
  const passes = []
  for (let i = 1; i < lead.length; i++) if (lead[i - 1] <= 0 && lead[i] > 0) passes.push((i - lead[i] / (lead[i] - lead[i - 1])) * dt)
  const cadence = passes.length > 1 ? (passes.length - 1) / (passes[passes.length - 1] - passes[0]) : 0
  let [slid, gone, reach, lift, knee, back] = [0, 0, -Infinity, -Infinity, -Infinity, -Infinity]
  for (const s of ['l', 'r']) {
    const toe = all((f) => f[`ball_${s}`])
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i]
      const [hip, kn] = [f[`thigh_${s}`], f[`calf_${s}`]]
      reach = Math.max(reach, toe[i][2] - f.pelvis[2])
      lift = Math.max(lift, toe[i][1] - ball)
      knee = Math.max(knee, kn[1] - hip[1])
      back = Math.max(back, Math.atan2(hip[2] - kn[2], hip[1] - kn[1]) * DEG)
    }
    // the middle half of every stand that is seen whole: landing and push-off roll over the sole, that is no slide
    const down = toe.map((p, i) => i > 0 && p[1] < ball + DOWN && p[2] - toe[i - 1][2] < (v / 2) * dt)
    for (let i = 2; i < frames.length; i++) {
      if (!down[i] || down[i - 1]) continue
      let end = i
      while (end < frames.length && down[end]) end++
      if (end === frames.length) break
      const n = end - 1 - i
      for (let k = i + Math.floor(n / 4) + 1; k <= i + Math.ceil((n * 3) / 4); k++) {
        slid += Math.hypot(toe[k][0] - toe[k - 1][0], toe[k][2] - toe[k - 1][2])
        gone += v * dt
      }
      i = end
    }
  }
  const lean = all((f) => Math.atan2(f.neck_01[2] - f.pelvis[2], f.neck_01[1] - f.pelvis[1]) * DEG)
  return {
    cadence, ground: cadence ? v / cadence : 0, reach, lift,
    // (never a foot down long enough to have a middle: no answer, and no pass)
    slip: gone ? slid / gone : NaN,
    lean: lean.reduce((a, b) => a + b, 0) / lean.length, knee, back,
  }
}


// ---- the page: put into the dev server of either tree, nothing of it is on disk ----

const PAGE = `
import * as THREE from 'three'
import { createBaseHero } from '/src/bases/hero/index.ts'
import { BaseWalker, WALKER } from '/src/bases/walker/index.ts'
import { makeCaptainState } from '/src/game/captain.ts'
import { gameShelf, wearMotion } from '/src/game/motion-body.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, forgeWorn, loadForge } from '/src/game/motion-loader.ts'
import { makeMoveState, stepMove } from '/src/game/move.ts'
import posture from '/src/features/astra-hero-motion-v7/register.ts'
import breathing from '/src/features/hero-breathing-micro-motion/register.ts'
import telegraph from '/src/features/hero-combat-telegraph-poses/register.ts'
import weight from '/src/features/hero-impact-weight/register.ts'
import polish from '/src/features/hero-locomotion-polish/register.ts'

const DT = 1 / 60
// of film, a case
const SECONDS = 1.6
const [W, H] = [320, 330]
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xb4c4d0)
const sun = new THREE.DirectionalLight(0xfff0dc, 2.6)
sun.position.set(-4, 7, -3)
scene.add(sun, new THREE.HemisphereLight(0xdfeaff, 0x8a7a60, 1.6))

// ---- the ground: a line every metre, and beside the way each metre's number (they begin again after 9) ----
const paint = (w, h, draw) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}
const LONG = 120
const grid = paint(256, 256, (g) => {
  g.fillStyle = '#9a927b'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#2b281f'
  for (const at of [0, 252]) { g.fillRect(at, 0, 4, 256); g.fillRect(0, at, 256, 4) }
})
grid.repeat.set(20, LONG)
const lay = (w, map, x) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, LONG).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map }))
  m.position.set(x, 0, LONG / 2 - 20)
  scene.add(m)
  return m
}
lay(20, grid, 0)
// (read from the side camera on the figure's right: up is +X there, and the numbers grow to the right)
const digits = paint(2560, 128, (g) => {
  g.fillStyle = '#ece4cb'
  g.fillRect(0, 0, 2560, 128)
  g.fillStyle = '#7a2413'
  g.font = 'bold 104px sans-serif'
  for (let i = 0; i < 10; i++) { g.fillRect(i * 256, 0, 8, 128); g.fillText(String(i), i * 256 + 26, 102) }
})
digits.repeat.set(LONG / 10, 1)
const tape = new THREE.Mesh(new THREE.PlaneGeometry(LONG, 0.5).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: digits }))
tape.position.set(-0.75, 0.02, LONG / 2 - 20)
scene.add(tape)

// ---- who runs ----
const side = new THREE.PerspectiveCamera(28, W / H, 0.1, 200)
const rear = new THREE.PerspectiveCamera(40, W / H, 0.1, 200)
let hero = null

async function make(home, body, v) {
  const element = body === 'stone' ? 'earth' : body
  const faction = { fire: 'flame', water: 'tide', air: 'gale', earth: 'stone', stone: 'stone' }[body]
  const camera = rear
  const root = new THREE.Group()
  const ctx = { mode: home ? 'city' : 'duel', phase: 'play', paused: false, scene, camera, element, player: () => (home ? null : root.position), hook: () => [] }
  // every clip first: a pack that came in late would be a different stride halfway through
  await loadForge(false)
  await forgeReady(null)
  if (home) {
    const h = await createBaseHero(faction)
    if (!h) throw new Error('no hero for ' + faction)
    const city = new THREE.Group()
    city.name = 'city'
    scene.add(city, h.root)
    const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
    const input = { moveX: 0, moveY: 0, sprint: true, lookX: 0, lookY: 0, wheel: 0, interact: false }
    h.state.groundAt = () => 0
    hero = {
      cap: h.captain, root: h.root, ctx, speed: () => walker.state.speed, go: () => (input.moveY = v / (WALKER.speed * WALKER.sprint)),
      tick() {
        walker.update(DT, input)
        h.root.position.set(walker.state.x, 0, walker.state.z)
        h.root.rotation.y = walker.state.yaw
        walker.locomotion(h.state)
        h.update(DT, 0)
      },
    }
  } else {
    if (!(await forgeWorn(body))) throw new Error('no fighter ' + body)
    const cap = forgeBody(body, element)
    const drive = wearMotion(cap, await gameShelf(), { id: body, sources: forgeSources(body), manifest: forgeManifest(body) })
    drive.element = element
    root.add(cap.root)
    scene.add(root)
    const state = Object.assign(makeCaptainState(), { grounded: true, alive: true, foeDist: 4, groundAt: () => 0 })
    const mv = makeMoveState()
    const it = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
    hero = {
      cap, root, ctx, speed: () => state.speed, go: () => (it.wantZ = v),
      tick() {
        stepMove(mv, it, DT)
        root.position.x += mv.vx * DT
        root.position.z += mv.vz * DT
        root.updateMatrixWorld(true)
        state.speed = Math.hypot(mv.vx, mv.vz)
        state.landed = mv.landed
        drive.wish(0, it.wantZ ? 1 : 0, it.wantZ > 5)
        cap.animator.update(DT, state)
        cap.animator.groundBoots?.(DT, state)
      },
    }
  }
  for (const f of [posture, breathing, telegraph, weight, polish]) f.mount?.(ctx)
  hero.features = [posture, breathing, telegraph, weight, polish]
}

const bones = new Map()
const P = new THREE.Vector3()
const at = (name) => {
  let b = bones.get(name)
  if (!b) hero.cap.root.traverse((o) => { if (!b && o.isBone && o.name === name) bones.set(name, (b = o)) })
  return P.setFromMatrixPosition(b.matrixWorld).toArray()
}
function tick() {
  hero.tick()
  const z = hero.root.position.z
  // the player's own camera: 5.6 m behind, 0.32 rad from above, at the chest (src/bases/walker/orbit.ts)
  rear.position.set(0, 1.45 + Math.sin(0.32) * 5.6, z - Math.cos(0.32) * 5.6)
  rear.lookAt(0, 1.05, z)
  side.position.set(-5.4, 1.15, z)
  side.lookAt(0, 0.86, z)
  for (const f of hero.features) f.update?.(hero.ctx, DT)
  hero.root.updateMatrixWorld(true)
}

const page = document.createElement('canvas')
const g = page.getContext('2d')
function shot(camera, w = W, h = H, clear = true) {
  renderer.setPixelRatio(1)
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false)
  renderer.autoClear = clear
  renderer.render(scene, camera)
  return renderer.domElement
}
const jpeg = () => page.toDataURL('image/jpeg', 0.88)
const lead = () => at('calf_r')[2] - at('calf_l')[2]
/** On to where the right knee next passes the left. */
function pass() {
  let was = lead()
  for (let i = 0; i < 240; i++) {
    tick()
    const now = lead()
    if (was <= 0 && now > 0) return
    was = now
  }
}

window.lab = {
  async go(home, body, v, joints, video) {
    await make(home, body, v)
    // (a drawn boot's sole has a thickness: where a foot stands is told from this figure standing)
    for (let i = 0; i < 1.5 / DT; i++) tick()
    const ball = Math.min(at('ball_l')[1], at('ball_r')[1])
    hero.go()
    for (let i = 0; i < 3 / DT; i++) tick()
    const frames = []
    for (let i = 0; i < 3 / DT; i++) {
      tick()
      frames.push(Object.fromEntries(joints.map((n) => [n, at(n)])))
    }
    const out = { frames, ball, speed: hero.speed(), strips: {}, video: [] }
    // eight moments, the same for either tree: at a walk they span a stride, at a run nearly two
    const every = v < 2 ? 8 : 6
    pass()
    const from = hero.root.position.z
    page.width = W * 8
    page.height = H * 2
    for (let i = 0; i < 8; i++) {
      if (i) for (let k = 0; k < every; k++) tick()
      for (const [n, c] of [side, rear].entries()) {
        g.drawImage(shot(c), i * W, n * H)
        g.fillStyle = 'rgba(15,17,22,.72)'
        g.fillRect(i * W + 6, n * H + 6, 118, 24)
        g.fillStyle = '#fff'
        g.font = '15px sans-serif'
        g.fillText('+' + (hero.root.position.z - from).toFixed(2) + ' m', i * W + 12, n * H + 23)
      }
    }
    out.strips = jpeg()
    // a camera that stands: the same point of the stride over and over, all in one picture
    // (without perspective: a metre is as wide at either end)
    const wide = 16.4
    const tall = (wide * H) / (W * 8)
    const still = new THREE.OrthographicCamera(-wide / 2, wide / 2, tall / 2, -tall / 2, 0.1, 60)
    pass()
    const z0 = hero.root.position.z
    still.position.set(-20, 4, z0 + 7.2)
    still.lookAt(0, 0.86, z0 + 7.2)
    const sky = scene.background
    const marks = []
    for (let i = 0; hero.root.position.z < z0 + 14.4; i++) {
      marks.push(hero.root.position.z - z0)
      shot(still, W * 8, H, i === 0)
      // (a sky that is painted anew would wipe out who is there already)
      scene.background = null
      pass()
    }
    page.width = W * 8
    page.height = H
    g.drawImage(renderer.domElement, 0, 0)
    scene.background = sky
    out.track = jpeg()
    out.marks = marks
    if (video) {
      page.width = W
      page.height = H * 2
      pass()
      for (let i = 0; i < SECONDS * 30; i++) {
        tick()
        tick()
        g.drawImage(shot(side), 0, 0)
        g.drawImage(shot(rear), 0, H)
        out.video.push(jpeg())
      }
    }
    return out
  },
}
window.ready = true
`

// ---- the run ----

const CASES = [true, false].flatMap((home) => [['walk', 1.4], ['jog', 3.9], ['sprint', 5.148]].map(([gait, v]) => ({ home, gait, v, name: `${home ? 'Base' : 'Match'} ${gait}` })))
const COLUMNS = [
  ['cadence', 'cycles/s', 1, 2], ['ground', 'ground per cycle (m)', 1, 2], ['reach', 'toe ahead of pelvis (cm)', 100, 1], ['lift', 'toe lift (cm)', 100, 1],
  ['slip', 'mid-stance slip', 1, 3], ['lean', 'trunk lean (deg)', 1, 1], ['knee', 'highest knee against hip (cm)', 100, 1], ['back', 'thigh behind (deg)', 1, 1],
]

async function main() {
  const fs = require('fs')
  const os = require('os')
  const path = require('path')
  const { execFileSync } = require('child_process')
  const { pathToFileURL } = require('url')
  const { chromium } = require('playwright')
  const env = process.env
  const root = path.resolve(__dirname, '../..')
  const body = env.BODY || 'fire'
  const against = env.AGAINST || 'b00c9e1d'
  const out = path.resolve(env.OUT || path.join(root, 'shots', 'loco-stride'))
  const video = env.VIDEO !== '0'
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'loco-stride-'))
  fs.mkdirSync(out, { recursive: true })
  const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 1 << 30 }).trim()
  const trees = [{ key: 'now', name: `now (${git('rev-parse', '--short=8', 'HEAD')}${git('status', '--porcelain', '--', 'src') ? ' + changes' : ''})`, dir: root }]
  if (against !== '-') {
    try {
      git('cat-file', '-e', `${against}^{commit}`)
    } catch {
      throw new Error(`${against} is not in this clone: git fetch --unshallow (or fetch that commit) first`)
    }
    const dir = path.join(tmp, 'before')
    fs.mkdirSync(dir)
    // (its source, models and settings are all the page asks for)
    execFileSync('sh', ['-c', 'git -C "$1" archive "$2" -- src tools/forge public/models vite.config.ts tsconfig.json package.json index.html | tar -x -C "$3"', 'sh', root, against, dir])
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'))
    trees.push({ key: 'before', name: `before (${against.slice(0, 8)})`, dir })
  }
  const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const servers = []
  try {
    for (const t of trees) {
      t.server = await createServer({
        root: t.dir, configFile: path.join(t.dir, 'vite.config.ts'), logLevel: 'error', cacheDir: path.join(tmp, `vite-${t.key}`),
        server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, optimizeDeps: { include: ['three'], entries: [] },
        plugins: [{
          name: 'loco-stride',
          resolveId: (id) => (id === '/@loco-stride.js' ? id : null),
          load: (id) => (id === '/@loco-stride.js' ? PAGE : null),
          configureServer: (s) => void s.middlewares.use((q, r, next) => {
            if (q.url !== '/loco-stride') return next()
            r.setHeader('content-type', 'text/html')
            r.end('<!doctype html><body><script type="module" src="/@loco-stride.js"></script>')
          }),
        }],
      })
      servers.push(t.server)
      await t.server.listen()
      t.port = t.server.httpServer.address().port
      t.cases = []
    }
    const jobs = CASES.flatMap((c, i) => trees.map((t) => ({ c, i, t })))
    const work = async () => {
      for (let j; (j = jobs.shift()); ) {
        const { c, i, t } = j
        const page = await browser.newPage({ viewport: { width: 400, height: 300 } })
        page.setDefaultTimeout(180000)
        const wrong = []
        page.on('pageerror', (e) => wrong.push(e.message))
        await page.goto(`http://127.0.0.1:${t.port}/loco-stride`)
        await page.waitForFunction(() => window.ready).catch((e) => { throw new Error(`${t.key}: ${wrong.join('; ') || e.message}`) })
        const r = await page.evaluate((a) => window.lab.go(...a), [c.home, body, c.v, JOINTS, video])
        if (wrong.length) throw new Error(`${t.key} ${c.name}: ${wrong.join('; ')}`)
        if (Math.abs(r.speed - c.v) > 0.02) throw new Error(`${t.key} ${c.name}: goes ${r.speed} m/s, not ${c.v}`)
        const save = (url, name) => { const f = path.join(tmp, `${t.key}-${i}-${name}.jpg`); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); return f }
        t.cases[i] = { ...c, gauge: gauge(r.frames, c.v, r.ball), strip: save(r.strips, 'strip'), track: save(r.track, 'track') }
        r.video.forEach((u, k) => save(u, `v${String(k).padStart(3, '0')}`))
        await page.close()
        console.log(`${t.key.padEnd(6)} ${c.name}`)
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, work))
    await sheets(browser, trees, out, tmp, video)
  } finally {
    await browser.close()
    for (const s of servers) await s.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  }

  const row = (t, c) => `| ${c.name} ${c.v} | ${t.key} | ${COLUMNS.map(([k, , by, n]) => (c.gauge[k] * by).toFixed(n)).join(' | ')} |`
  const report = [
    `Fighter: ${body}. ${trees.map((t) => t.name).join(', ')}. 3 s of steady going at 60 ticks a second.`, '',
    `| case (m/s) | build | ${COLUMNS.map((c) => c[1]).join(' | ')} |`, `|${' --- |'.repeat(COLUMNS.length + 2)}`,
    ...CASES.flatMap((_, i) => trees.map((t) => row(t, t.cases[i]))),
  ].join('\n')
  fs.writeFileSync(path.join(out, 'report.md'), report + '\n')
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(trees.map((t) => ({ build: t.name, body, cases: t.cases.map(({ name, v, gauge: g }) => ({ name, v, ...g })) })), null, 2) + '\n')
  console.log(`\n${report}\n`)
  if (trees[1]) {
    const less = CASES.filter((_, i) => trees[0].cases[i].gauge.ground < trees[1].cases[i].gauge.ground - 0.01)
    console.log(less.length ? `SHORTER than before: ${less.map((c) => c.name).join(', ')}` : 'As much ground a stride as before, or more, in every case.')
  }
  console.log(out)
}

/** Strips, tracks and the film, each case with its name on it. */
async function sheets(browser, trees, out, tmp, video) {
  const fs = require('fs')
  const path = require('path')
  const { execFileSync } = require('child_process')
  const data = (f) => `data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}`
  const said = (t, c) => `${c.name} ${c.v} m/s, ${t.name}: ${c.gauge.ground.toFixed(2)} m a stride, ${c.gauge.cadence.toFixed(2)} strides a second`
  const page = await browser.newPage({ viewport: { width: 1920, height: 400 } })
  const css = 'body{margin:0;background:#14161c;color:#f3ead2;font:600 19px sans-serif}p{margin:0;padding:7px 10px 5px}.now{color:#ffb14a}.before{color:#8fd0ff}div{overflow:hidden}img{display:block;width:1920px}'
  const sheet = async (name, kind, box) => {
    const rows = CASES.flatMap((_, i) => [...trees].reverse().map((t) => `<p class="${t.key}">${said(t, t.cases[i])}</p><div style="height:${box[0]}px"><img src="${data(t.cases[i][kind])}" style="margin-top:${-box[1]}px"></div>`))
    await page.setContent(`<style>${css}</style>${rows.join('')}`)
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())))
    await page.screenshot({ path: path.join(out, name), type: 'jpeg', quality: 82, fullPage: true })
  }
  await sheet('side.jpg', 'strip', [247, 0])
  await sheet('rear.jpg', 'strip', [247, 247.5])
  await sheet('track.jpg', 'track', [247, 0])
  if (!video) return
  // a frame of the film: before on the left, now on the right, each from the side and from behind
  const [w, h] = [320 * trees.length, 330 * 2 + 58]
  await page.setViewportSize({ width: w, height: h })
  await page.setContent('<style>body{margin:0}</style><canvas></canvas>')
  let n = 0
  for (const [i, c] of CASES.entries()) {
    const cols = [...trees].reverse().map((t) => ({
      now: t.key === 'now', head: t.key === 'now' ? 'NOW' : 'BEFORE #440', sub: `${t.cases[i].gauge.ground.toFixed(2)} m a stride`,
      frames: Array.from({ length: 48 }, (_, k) => data(path.join(tmp, `${t.key}-${i}-v${String(k).padStart(3, '0')}.jpg`))),
    }))
    const urls = await page.evaluate(async ([cols, title, w, h]) => {
      const cv = document.querySelector('canvas')
      cv.width = w
      cv.height = h
      const g = cv.getContext('2d')
      const load = (u) => new Promise((go, no) => { const m = new Image(); m.onload = () => go(m); m.onerror = no; m.src = u })
      const pics = await Promise.all(cols.map((c) => Promise.all(c.frames.map(load))))
      return pics[0].map((_, k) => {
        g.fillStyle = '#14161c'
        g.fillRect(0, 0, w, h)
        g.font = '600 17px sans-serif'
        g.fillStyle = '#f3ead2'
        g.fillText(title, 10, 22)
        cols.forEach((c, x) => {
          g.fillStyle = c.now ? '#ffb14a' : '#8fd0ff'
          g.fillText(`${c.head}: ${c.sub}`, x * 320 + 10, 46)
          g.drawImage(pics[x][k], x * 320, 58)
        })
        return cv.toDataURL('image/jpeg', 0.9)
      })
    }, [cols, `${c.name}, ${c.v} m/s (a line every metre)`, w, h])
    for (const u of urls) fs.writeFileSync(path.join(tmp, `film-${String(n++).padStart(4, '0')}.jpg`), Buffer.from(u.split(',')[1], 'base64'))
  }
  const film = ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(tmp, 'film-%04d.jpg')]
  try {
    execFileSync('ffmpeg', [...film, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', path.join(out, 'compare.mp4')])
    // (small enough for a page: without the walks, which take their time)
    const runs = CASES.flatMap((c, i) => (c.gait === 'walk' ? [] : [`between(n,${i * 48},${i * 48 + 47})`])).join('+')
    execFileSync('ffmpeg', [...film, '-vf', `select='${runs}',setpts=N/30/TB,fps=15,scale=420:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none`, path.join(out, 'compare.gif')])
  } catch (e) {
    console.log('no film (ffmpeg):', e.message)
  }
}

module.exports = { JOINTS, gauge }
if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1 })
