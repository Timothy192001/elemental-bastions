// npm run build && node tools/shots/live-sprint-audit.cjs
// Playwright setup as in tools/visual-critic/README.md. No server or dev imports.
// REFS=/workspace/eb-ref-wave/frames OUT=shots/live-sprint-audit
// Each JPEG pairs two views with the same nine supplied reference frames.
// Report and world tracks stay in the local output folder.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const origin = 'http://127.0.0.1:47430/'

// Only serve regular files inside the build, including after resolving links.
function asset(dir, url) {
  try {
    const u = new URL(url)
    if (u.origin !== new URL(origin).origin) return null
    const name = decodeURIComponent(u.pathname)
    const file = fs.realpathSync(path.resolve(dir, name === '/' ? 'index.html' : '.' + name))
    return file.startsWith(dir + path.sep) && fs.statSync(file).isFile() ? file : null
  } catch { return null }
}

async function open(page, home) {
  const dist = fs.realpathSync(path.join(root, 'dist'))
  await page.route('**/*', route => {
    const file = asset(dist, route.request().url())
    return route.fulfill(file ? { path: file } : { status: 404 })
  })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({
      version: 1, faction: 'flame', resources: { gold: 250, essence: 50 },
    }))
    // Base has its own scene and renderer. Listen to Three's observer events.
    window.observed = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', e => window.observed.push(e.detail))
  })
  const wait = fn => page.waitForFunction(fn, null, { polling: 200, timeout: 300000 })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await wait(() => window.__bastions && document.getElementById('boot').hidden && !window.__bastions.loadInfo().up)
  console.log('Built game loaded')
  if (home) {
    await page.evaluate(() => {
      document.querySelector('[data-act="modes"]')?.click()
      window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' })
    })
    await wait(() => {
      const city = window.__bastions.cityInfo()
      if (city?.failed) throw Error(String(city.failed))
      return city?.ready
    })
    await page.evaluate(() => window.__bastions.cityHold(true))
    console.log('Base ready')
  } else {
    await page.evaluate(() => window.__bastions.startMode('fire', {
      mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai',
      weather: 'clear', army: 'standard', duel: { foe: 'water', rounds: 3, standoff: false, dojo: 'stand' },
    }))
    await wait(() => ['play', 'intro'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up)
    await page.evaluate(() => window.__bastions.skipIntro())
    await wait(() => window.__bastions.state === 'play')
    await page.evaluate(() => {
      const h = window.__bastions
      h.freezeSim(true)
      h.skipIntro()
      h.advanceSim(4)
      h.stillFoes(600, true)
      h.filmLook(true)
      h.warp(6, -10)
      h.warpFoe(6, 17)
      h.hold({ yaw: 0 })
      h.playOut(1)
    })
  }
}
const joints = ['pelvis', 'neck_01', ...['l', 'r'].flatMap(s =>
  ['thigh', 'calf', 'ball', 'upperarm', 'lowerarm', 'hand'].map(j => j + '_' + s))]

// World coordinates, metres. The two crossings bracket a stride, even when
// its duration isn't divisible by eight ticks. Both views use the same ticks.
function measure(frames, hz) {
  if (!Number.isFinite(hz) || hz <= 0 || frames.length < 9) throw Error('Short or invalid track')
  for (const f of frames) {
    for (const key of ['root', ...joints]) {
      if (!Array.isArray(f[key]) || f[key].length !== 3 || !f[key].every(Number.isFinite)) throw Error('Bad point ' + key)
    }
    if (!Number.isFinite(f.left) || !Number.isFinite(f.right)) throw Error('Missing soles')
  }
  const first = frames[0].root, last = frames.at(-1).root
  const dx = last[0] - first[0], dz = last[2] - first[2]
  const length = Math.sqrt(dx * dx + dz * dz)
  if (length < 0.1) throw Error('Stationary track')
  const forward = (p, q) => ((p[0] - q[0]) * dx + (p[2] - q[2]) * dz) / length
  const step = length / (frames.length - 1)
  const passes = []
  let prev
  frames.forEach((f, i) => {
    if (i && Math.abs(forward(f.root, frames[i - 1].root) - step) > 0.1 * step) throw Error('Uneven travel')
    const lead = forward(f.calf_r, f.calf_l)
    if (prev <= 0 && lead > 0) passes.push(i - lead / (lead - prev))
    prev = lead
  })
  if (passes.length < 2) throw Error('No complete stride')
  const start = passes[0], period = passes[1] - start
  if (period < 8) throw Error('Undersampled stride')
  const ticks = Array.from({ length: 8 }, (_, i) => Math.round(start + period * i / 8))
  const cycle = frames.slice(Math.ceil(start), Math.ceil(passes[1]))
  const deg = 180 / Math.PI
  const range = a => [Math.min(...a), Math.max(...a)]
  const height = cycle.map(f => f.pelvis[1] - f.root[1])
  const lean = cycle.map(f => deg * Math.atan2(forward(f.neck_01, f.pelvis), f.neck_01[1] - f.pelvis[1]))
  const gap = cycle.map(f => Math.min(f.left, f.right))
  const angles = [], knees = [], thighs = [], hands = []
  let slide = 0, travel = 0, intervals = 0
  for (const s of ['l', 'r']) {
    for (const f of cycle) {
      const hip = f['thigh_' + s], knee = f['calf_' + s]
      knees.push(knee[1] - hip[1])
      thighs.push(deg * Math.atan2(forward(knee, hip), hip[1] - knee[1]))
      const elbow = f['lowerarm_' + s], hand = f['hand_' + s]
      hands.push(forward(hand, f.pelvis))
      const a = f['upperarm_' + s].map((x, i) => x - elbow[i])
      const b = hand.map((x, i) => x - elbow[i])
      const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
      const cos = dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b))
      if (!Number.isFinite(cos)) throw Error('Invalid arm')
      angles.push(deg * Math.acos(Math.max(-1, Math.min(1, cos))))
    }
    // Measure only complete holds, including those crossing the cycle boundary.
    // A low, fast forward swing is not stance. Keep backward slip measurable.
    const ball = f => f['ball_' + s]
    const down = frames.map((f, i) => i > 0 && (s === 'l' ? f.left : f.right) <= 0.02 &&
      forward(ball(f), ball(frames[i - 1])) < step / 2)
    for (let i = 2; i < frames.length; i++) {
      if (!down[i] || down[i - 1]) continue
      let end = i
      while (down[end]) end++
      if (end === frames.length || end - i < 2) continue
      const mid = (i + end - 1) / 2
      if (mid < start || mid >= passes[1]) continue
      const trim = Math.floor((end - i - 1) / 4)
      for (let k = i + 1 + trim; k < end - trim; k++) {
        const p = ball(frames[k]), q = ball(frames[k - 1])
        const x = p[0] - q[0], z = p[2] - q[2]
        slide += Math.sqrt(x * x + z * z)
        travel += forward(frames[k].root, frames[k - 1].root)
        intervals++
      }
    }
  }
  return {
    ticks, start, period, hz, speedMps: step * hz, strideM: step * period,
    flight: gap.some(y => y > 0.05), flightTicks: gap.filter(y => y > 0.05).length,
    cycleTicks: gap.length, clearanceM: Math.max(...gap),
    peakKneeAboveHipM: Math.max(...knees), peakThighDeg: Math.max(...thighs),
    elbowDeg: range(angles), wristForwardM: range(hands), leanDeg: range(lean),
    pelvisRangeM: Math.max(...height) - Math.min(...height),
    stanceIntervals: intervals, slideM: intervals ? slide : null, slideRatio: intervals ? slide / travel : null,
  }
}
// This runs synchronously in the built page while its automatic clock is held.
// Save pixels at the actual pose. Neither changing the gameplay camera nor
// reconstructing a skeleton from the clips would show the same final joints.
function record({ home, sprint, joints }) {
  const h = window.__bastions
  const key = (code, down) => document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
  if (home) {
    h.cityRun(1)
    h.cityWarp(0, 28, Math.PI)
    h.cityRun(1)
    key('KeyW', true)
    if (sprint) key('ShiftLeft', true)
  }
  const game = h.debug()
  const scene = home ? window.observed.find(s => s.isScene && s.getObjectByName('base-hero-flame')) : game.scene
  const renderer = home ? window.observed.find(o => o.isWebGLRenderer && o.domElement.closest('.ebct-root')) : game.renderer
  // Other captains may have rings. Require the live player's position too.
  const player = home ? h.cityInfo().at : h.snapshot().player
  const hero = scene?.children.find(o => (home ? o.name === 'base-hero-flame' : o.children[1]?.name === 'ring') &&
    Math.abs(o.position.x - player.x) < 0.02 && Math.abs(o.position.z - player.z) < 0.02)
  if (!hero || !renderer) throw Error('Live player or renderer missing')
  const bones = joints.map(name => {
    const b = hero.getObjectByName(name)
    if (!b?.isBone) throw Error('Missing bone ' + name)
    return b
  })
  const hz = 30
  const intent = { yaw: 0, forward: 1, sprint: true }
  const step = home ? () => h.cityRun(1 / hz) : () => { h.hold(intent); h.playOut(1 / hz, 1 / hz) }
  const from = hero.position.clone()
  for (let i = 0; i < hz; i++) step()
  const dir = hero.position.clone().sub(from)
  dir.y = 0
  dir.normalize()
  console.log('travel', from.toArray().join(), hero.position.toArray().join(), dir.toArray().join())

  // Duel has no cityPosture. Cache the same boot vertices as gaugePosture
  // and sample the arena height at each boot's lowest point on the slope.
  const feet = [[], []]
  if (!home) hero.traverseVisible(m => {
    if (!m.isSkinnedMesh) return
    const { skinIndex, skinWeight, position } = m.geometry.attributes
    const side = m.skeleton.bones.map(b => /^(foot|ball)_l$/.test(b.name) ? 0 : /^(foot|ball)_r$/.test(b.name) ? 1 : -1)
    const indices = m.geometry.index ? new Set(m.geometry.index.array) : null
    for (let i = 0; i < position.count; i++) {
      if (indices && !indices.has(i)) continue
      let best = 0
      for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k
      const j = side[skinIndex.getComponent(i, best)]
      if (j >= 0) feet[j].push({ m, i })
    }
  })
  if (!home && feet.some(list => list.length < 6)) throw Error('No skinned boots')
  const v = from.clone()
  function clearance(list) {
    let low = Infinity, x = 0, z = 0
    for (let n = 0; n < list.length; n++) {
      const p = list[n]
      p.m.getVertexPosition(p.i, v).applyMatrix4(p.m.matrixWorld)
      if (v.y < low) {
        low = v.y
        x = v.x
        z = v.z
      }
    }
    return low - h.groundHere(x, z).h
  }

  const camera = game.camera.clone()
  camera.clearViewOffset()
  camera.zoom = 1
  camera.fov = 29
  const screen = renderer.domElement
  camera.aspect = screen.width / screen.height
  const depth = 4.6 * Math.max(1, 1 / camera.aspect)
  // The side camera passes behind a courtyard lamp. Keep the near plane
  // just outside the stride so foreground props cannot cover the runner.
  camera.near = depth - 1.25
  camera.updateProjectionMatrix()
  const size = Math.min(screen.width, screen.height)
  const w = 288
  const frames = Array.from({ length: 96 }, () => Object.fromEntries(['root', ...joints].map(k => [k, [0, 0, 0]])))
  const sheets = [0, 1].map(() => {
    const c = document.createElement('canvas')
    c.width = w * 12
    c.height = w * 8
    return c.getContext('2d')
  })
  function draw(n, view) {
    const x = hero.position.x, y = hero.position.y + 1, z = hero.position.z
    const side = view ? Math.SQRT1_2 : 1, rear = view ? Math.SQRT1_2 : 0
    camera.position.set(x - depth * (dir.z * side + dir.x * rear), y, z + depth * (dir.x * side - dir.z * rear))
    camera.lookAt(x, y, z)
    renderer.render(scene, camera)
    sheets[view].drawImage(screen, (screen.width - size) / 2, (screen.height - size) / 2, size, size,
      (n % 12) * w, Math.floor(n / 12) * w, w, w)
  }

  let prev, count = 0, end = frames.length
  for (let i = 0; i < end; i++) {
    step()
    hero.updateMatrixWorld(true)
    const f = frames[i]
    hero.position.toArray(f.root)
    for (let j = 0; j < joints.length; j++) v.setFromMatrixPosition(bones[j].matrixWorld).toArray(f[joints[j]])
    const soles = home ? h.cityPosture().sole : null
    f.left = home ? soles[0] : clearance(feet[0])
    f.right = home ? soles[1] : clearance(feet[1])
    const lead = (f.calf_r[0] - f.calf_l[0]) * dir.x + (f.calf_r[2] - f.calf_l[2]) * dir.z
    if (prev <= 0 && lead > 0 && ++count === 2) end = Math.min(end, i + (sprint ? 7 : 14))
    if (count < 2) {
      draw(i, 0)
      draw(i, 1)
    }
    prev = lead
  }
  window.strips = { sheets, w }
  if (home) {
    key('KeyW', false)
    if (sprint) key('ShiftLeft', false)
  }
  return frames.slice(0, end)
}
// Crop the phone controls out of the supplied 720 x 1566 frames. The reference
// row is context, never used to infer contact or the timing of a pose.
async function comparison({ refs, name, result }) {
  const { w, sheets } = window.strips
  const c = document.createElement('canvas')
  c.width = 8 * w
  c.height = 3 * w + 186
  const g = c.getContext('2d')
  g.fillStyle = '#111923'
  g.fillRect(0, 0, c.width, c.height)
  function label(str, x, y, color = '#e2edf6', size = 21) {
    g.fillStyle = color
    g.font = 'bold ' + size + 'px sans-serif'
    g.fillText(str, x, y)
  }
  label(name, 14, 38, '#ffba73', 30)
  label('Flame    /    ' + result.speedMps.toFixed(2) + ' m/s    /    ' + result.strideM.toFixed(2) + ' m per stride', 330, 37)
  label('Side     •     Right knee passes left at 0%', 1010, 37)
  const bottom = 2 * w + 186
  for (let i = 0; i < 8; i++) {
    const tick = result.ticks[i]
    for (let v = 0; v < 2; v++) {
      const y = 56 + v * (w + 46)
      g.drawImage(sheets[v].canvas, tick % 12 * w, Math.floor(tick / 12) * w, w, w, i * w, y, w, w)
      g.fillStyle = '#10161ddd'
      g.fillRect(i * w, y, 87, 31)
      label(i * 12.5 + '%', i * w + 9, y + 23, '#fff', 18)
    }
  }
  label('Rear three-quarter     •     45° from side, same ticks', 14, w + 87)
  label('Reference   /   Stride', 14, bottom - 23, '#ffba73')
  label('Side 1–5     •     Casting and effects obscure some poses', w + 14, bottom - 23)
  label('Launch 1–3     •     Separate moments', 6 * w + 10, bottom - 23)
  const images = await Promise.all(refs.map(async url => {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  }))
  for (let i = 0; i < images.length; i++) {
    const img = images[i]
    if (!i) g.drawImage(img, 0, bottom, w, w)
    else {
      const s = img.width / 720
      const x = [0, 0, 55, 23, 34, 12, 96, 96, 78][i]
      g.drawImage(img, x * s, 642 * s, 400 * s, 458 * s, w + (i - 1) * 252, bottom, 252, w)
    }
  }
  return c.toDataURL('image/jpeg', 0.94)
}
const cases = ['Base sprint', 'Base walk', 'Combat sprint']

// Keep one copy of the reference row on the all-cases sheet.
async function overview(urls) {
  const images = await Promise.all(urls.map(async url => {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  }))
  const c = document.createElement('canvas')
  c.width = images[0].width
  const pair = 2 * (c.width / 8) + 102
  c.height = pair * (images.length - 1) + images[0].height
  const ctx = c.getContext('2d')
  images.forEach((image, i) => ctx.drawImage(image, 0, pair * i))
  return c.toDataURL('image/jpeg', 0.94)
}

function report(out) {
  const records = cases.map(name => {
    const id = name.toLowerCase().replace(' ', '-')
    const frames = JSON.parse(fs.readFileSync(path.join(out, id + '.json'), 'utf8'))
    return { name, image: id + '.jpg', track: id + '.json', ...measure(frames, 30) }
  })
  const notes = [
    'Flame in the built game, low quality, 30 Hz. Base uses forward input and holds Shift for sprint. Combat uses Duel with a stationary opponent.',
    'Successive right-knee passes define one cycle. Each column uses the nearest live tick to its target eighth. Both cameras capture that tick. Angles are in degrees.',
    'Flight requires both skinned boots more than 5 cm above the local floor. Clearance is the highest gap below the lower boot. The table counts qualifying ticks over all stride ticks.',
    'Knee height is relative to the same-side hip. Thigh angle is measured forward from vertical down. Elbow is the interior angle. Lean is pelvis to neck from upright along travel. Pelvis range is floor-relative.',
    'Slide in cm sums the horizontal world path of both ball joints during mid-stance. The percentage divides that distance by root travel over the same intervals. Foot roll can contribute. A hold requires a sole within 2 cm of the floor and forward motion below half body speed. Only complete holds count. A dash means no usable interval.',
    'The supplied frames show different moments, including casting and launch. No reference timings or angles are inferred. Walk is a control.',
  ]
  const cm = n => (n * 100).toFixed(1).replace(/^-0\.0$/, '0.0')
  const range = a => a.map(x => x.toFixed(1)).join('–')
  const lines = [
    '# Live stride audit', '', '[All six strips and references](comparison.jpg)', '',
    '| Case | m/s | m/stride | Flight | Clearance cm | Knee vs hip cm | Thigh peak | Elbow | Lean | Pelvis cm | Slide cm | Slide % | Intervals |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...records.map(r => '| ' + [
      '[' + r.name + '](' + r.image + ')', r.speedMps.toFixed(2), r.strideM.toFixed(2),
      r.flightTicks + '/' + r.cycleTicks, cm(r.clearanceM), cm(r.peakKneeAboveHipM),
      r.peakThighDeg.toFixed(1), range(r.elbowDeg), range(r.leanDeg), cm(r.pelvisRangeM),
      r.slideM === null ? '—' : cm(r.slideM), r.slideRatio === null ? '—' : cm(r.slideRatio), r.stanceIntervals,
    ].join(' | ') + ' |'),
    '', ...notes.map(s => '- ' + s), '',
  ]
  fs.writeFileSync(path.join(out, 'report.md'), lines.join('\n'))
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ notes, records }, null, 2) + '\n')
}
async function main() {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const out = path.resolve(process.env.OUT || path.join(root, 'shots/live-sprint-audit'))
  const folder = process.env.REFS || '/workspace/eb-ref-wave/frames'
  const files = ['run_crop_5.6', ...[1, 2, 3, 4, 5].map(n => 'sprint_side_' + n), ...[1, 2, 3].map(n => 'sprint_start_' + n)]
  const refs = files.map(id => 'data:image/png;base64,' + fs.readFileSync(path.join(folder, id + '.png')).toString('base64'))
  fs.mkdirSync(out, { recursive: true })
  const urls = new Map()
  for (const home of [false, true]) {
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    try {
      const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
      page.setDefaultTimeout(240000)
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', m => { if (m.type() === 'error' || m.text().startsWith('travel')) console.log(m.text().slice(0,240)) })
      await open(page, home)
      for (const name of cases.filter(n => n.startsWith('Base') === home)) {
        const sprint = name.endsWith('sprint')
        console.log('Recording', name)
        const frames = await page.evaluate(record, { home, sprint, joints })
        if (errors.length) throw Error(errors.join('\n'))
        const file = name.toLowerCase().replace(' ', '-')
        fs.writeFileSync(path.join(out, file + '.json'), JSON.stringify(frames))
        const result = measure(frames, 30)
        console.log(result)
        if (sprint ? result.speedMps < 5 : result.speedMps > 1.65) throw Error('Unexpected speed for ' + name)
        const data = await page.evaluate(comparison, { refs, name, result })
        urls.set(name, data)
        fs.writeFileSync(path.join(out, file + '.jpg'), Buffer.from(data.split(',')[1], 'base64'))
      }
      if (urls.size === cases.length) {
        const all = await page.evaluate(overview, cases.map(name => urls.get(name)))
        fs.writeFileSync(path.join(out, 'comparison.jpg'), Buffer.from(all.split(',')[1], 'base64'))
      }
    } finally { await browser.close() }
  }
  report(out)
}
module.exports = { asset, measure, report }
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1 })
