// What a phone's processor does in a frame, by source file, and what it leaves for the garbage collector: the base, City
// Defense, a duel and a siege, each on a touch screen. The picture itself is not drawn (every GL draw is only counted), so
// the numbers are the script's alone and frames come fast; the counts say what the graphics chip would be given.
// Needs a build with names and a map: npx vite build --minify false --sourcemap --outDir dist-prof
// env: ROOT (dist-prof), SCENES (city,defend,duel,siege), FRAMES (100), OFF=<feature id,...> (not mounted; `all`),
//   (frames under 9 ms look like a 120 Hz screen, of which the game skips every second call: use THROTTLE, or OFF)
//   TOP (22), QUALITY (auto), THROTTLE (1), OUT=<json file>. Under a minute a scene; run scenes at the same time.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { serve } = require('./phone-common.cjs')
const env = process.env
const ROOT = env.ROOT || 'dist-prof'
const FRAMES = Number(env.FRAMES || 100)
const TOP = Number(env.TOP || 22)
const maps = new Map()

const { SourceMap } = require('module')
function place(url, line, column) {
  const file = path.resolve(__dirname, '../..', ROOT, new URL(url).pathname.slice(1) + '.map')
  if (!maps.has(file)) maps.set(file, fs.existsSync(file) ? new SourceMap(JSON.parse(fs.readFileSync(file, 'utf8'))) : null)
  const at = maps.get(file)?.findEntry(line, column)
  if (!at?.originalSource) return { file: '?', line: 0 }
  const s = at.originalSource.replace(/^(\.\.\/)+/, '')
  return { file: s.includes('node_modules/three/') ? 'three' : s, line: at.originalLine + 1 }
}
const group = (f) => (/^src\/features\/[^/]+\//.test(f) ? f.split('/').slice(0, 3).join('/') : f)

/** ms or bytes a frame by function and by file (`own`), and by the feature or file they were called for (`owed`). */
function table(root, own, per) {
  const byFn = new Map(), byFile = new Map(), owed = new Map()
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v)
  const walk = (n, feature) => {
    const c = n.callFrame
    const at = /^http/.test(c.url) ? place(c.url, c.lineNumber, c.columnNumber) : { file: '(engine)', line: 0 }
    const f = group(at.file)
    const mine = f.startsWith('src/features/') && !f.endsWith('.ts') ? f : feature
    const v = own(n) / per
    if (v) {
      add(byFn, `${c.functionName || '(anonymous)'}  ${at.file}:${at.line}`, v)
      add(byFile, f, v)
      if (mine) add(owed, mine, v)
    }
    for (const k of n.children || []) walk(k, mine)
  }
  walk(root, '')
  const top = (m) => [...m].sort((a, b) => b[1] - a[1])
  return { total: top(byFile).reduce((a, [, v]) => a + v, 0), fn: top(byFn), file: top(byFile), feature: top(owed) }
}

const show = (title, list, unit, k = 1) => console.log(`  ${title}\n` + list.slice(0, TOP).map(([n, v]) => `    ${(v * k).toFixed(unit === 'ms' ? 3 : 0).padStart(8)} ${unit}  ${n}`).join('\n'))

async function scene(browser, port, name) {
  const began = Date.now()
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  await page.addInitScript(([q, off]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"version":1,"faction":"stone","resources":{"gold":250,"essence":50}}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    window.__off = off
    const g = (window.__gl = { on: false, calls: 0, tris: 0, targets: {}, uploads: 0, bytes: 0, objects: {}, relook: {} })
    const P = WebGL2RenderingContext.prototype
    const fb = new WeakMap()
    const bind = P.bindFramebuffer
    P.bindFramebuffer = function (t, f) { fb.set(this, f); return bind.call(this, t, f) }
    const count = (gl, n, inst) => {
      g.calls++; g.tris += (n / 3) * inst
      const v = gl.getParameter ? gl.__vp : null
      const key = `${fb.get(gl) ? 'target' : 'screen'} ${v ? v.join('x') : '?'}`
      const t = (g.targets[key] ||= { calls: 0, tris: 0 }); t.calls++; t.tris += (n / 3) * inst
      if (g.obj) { const o = (g.objects[nameOf(g.obj)] ||= { calls: 0, tris: 0 }); o.calls++; o.tris += (n / 3) * inst }
    }
    const nameOf = (o) => { const l = []; for (let p = o; p && l.length < 3; p = p.parent) if (p.name) l.unshift(p.name); if (l.length) return l.join(' > '); const m = [o?.material].flat()[0]; return `${o?.type || '?'} ${m?.name || m?.type || ''} ${m?.customProgramCacheKey?.().slice(0, 30) || ''} ${Math.round((o?.geometry?.index?.count ?? o?.geometry?.attributes?.position?.count ?? 0) / 3)}${o?.isInstancedMesh ? ' x' + o.count : ''}` }
    const last = new WeakMap()
    window.__relook = (m, o, params, key, lights, props) => {
      if (!g.on) return
      const was = last.get(m)
      let why = 'first'
      if (was) {
        const diff = Object.keys(params).filter((k) => typeof params[k] !== 'object' && typeof params[k] !== 'function' && params[k] !== was.params[k])
        why = diff.length ? 'changed ' + diff.slice(0, 4).join(',') : was.lights !== lights ? 'lights' : was.version !== m.version ? 'needsUpdate' : 'environment or fog'
      }
      last.set(m, { params: { ...params }, lights, version: m.version })
      const k = `${why}  ${m.name || m.type}  on ${nameOf(o)}`
      g.relook[k] = (g.relook[k] || 0) + 1
    }
    const vp = P.viewport
    P.viewport = function (x, y, w, h) { this.__vp = [w, h]; return vp.call(this, x, y, w, h) }
    for (const [k, at] of [['drawElements', 1], ['drawArrays', 2]]) { const was = P[k]; P[k] = function (...a) { if (!g.on) return was.apply(this, a); count(this, a[at], 1) } }
    for (const [k, at, i] of [['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]]) { const was = P[k]; P[k] = function (...a) { if (!g.on) return was.apply(this, a); count(this, a[at], a[i]) } }
    for (const k of ['bufferSubData', 'bufferData', 'texSubImage2D']) { const was = P[k]; P[k] = function (...a) { if (g.on) { g.uploads++; const d = a.find((x) => ArrayBuffer.isView(x)); g.bytes += d ? (k === 'bufferSubData' && a[4] ? a[4] * d.BYTES_PER_ELEMENT : d.byteLength) : 0 } return was.apply(this, a) } }
  }, [env.QUALITY || 'auto', (env.OFF || '').split(',').filter(Boolean)])
  // (in the served copy only) which object each draw is for, and which materials look for their shader anew every frame
  await page.route('**/assets/index-*.js', async (r) => {
    const res = await r.fetch()
    let js = await res.text()
    js = js.replace(/(this\.renderBufferDirect = function\(camera, scene2, geometry2, material2, object, group\) \{)/, '$1 window.__gl.obj = object;')
    js = js.replace(/(const programCacheKey = programCache\.getProgramCacheKey\(parameters2\);)/, '$1 window.__relook?.(material2, object, parameters2, programCacheKey, lightsStateVersion, properties.get(material2));')
    await r.fulfill({ response: res, body: js })
  })
  await page.goto(`http://127.0.0.1:${port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden && window.__bastions.warmed(), null, { polling: 200 })
  await page.evaluate(() => { window.__gl.on = true })
  if (name === 'city' || name === 'defend') {
    await page.evaluate(() => window.__bastions.openCity())
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    if (name === 'defend') await page.evaluate(() => window.__bastions.cityDefend(true))
  } else {
    await page.evaluate((mode) => window.__bastions.startMode('earth', { mode, map: mode === 'duel' ? 'plain' : 'bastions', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe: 'fire', rounds: 3, standoff: false, dojo: false } }), name)
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.evaluate(() => { const H = window.__bastions; H.skipIntro(); for (let i = 0; i < 6; i++) H.advanceSim(0.5, 1 / 30), H.skipIntro(); if (H.snapshot().mode === 'siege') H.clash?.() })
  }
  const cdp = await page.context().newCDPSession(page)
  if (env.THROTTLE) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(env.THROTTLE) })
  const run = (n) => page.evaluate((n) => new Promise((go) => {
    const g = window.__gl
    Object.assign(g, { calls: 0, tris: 0, targets: {}, uploads: 0, bytes: 0, objects: {}, relook: {} })
    const ms = []
    let last = performance.now(), k = 0
    const f = () => {
      const now = performance.now()
      if (k) ms.push(now - last)
      last = now
      // (somebody has to fight for there to be something to see)
      if (k % 45 === 0) { window.__bastions.setHealth?.(1); window.__bastions.duelHeal?.() }
      if (k++ < n) requestAnimationFrame(f)
      else go({ ms, calls: g.calls / n, tris: g.tris / n, uploads: g.uploads / n, bytes: g.bytes / n, targets: g.targets, objects: g.objects, relook: g.relook })
    }
    requestAnimationFrame(f)
  }), n)
  await run(40)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
  await cdp.send('Profiler.start')
  await cdp.send('Performance.enable')
  const page0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  const cpu = await run(FRAMES)
  const page1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  const each = (k, f = 1) => (((page1[k] - page0[k]) * f) / FRAMES).toFixed(2)
  const { profile } = await cdp.send('Profiler.stop')
  await cdp.send('HeapProfiler.enable')
  // (what the collector took away again counts too: that is the rubbish)
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true })
  await run(FRAMES)
  const { profile: heap } = await cdp.send('HeapProfiler.stopSampling')
  const nodes = new Map(profile.nodes.map((n) => [n.id, { ...n, us: 0, children: [] }]))
  for (const n of profile.nodes) for (const c of n.children || []) nodes.get(n.id).children.push(nodes.get(c))
  profile.samples.forEach((id, i) => { nodes.get(id).us += profile.timeDeltas[i] })
  const idle = new Set(['(idle)', '(program)', '(root)'])
  const time = table(nodes.get(profile.nodes[0].id), (n) => (idle.has(n.callFrame.functionName) ? 0 : n.us / 1000), FRAMES)
  const mem = table(heap.head, (n) => n.selfSize, FRAMES)
  const s = [...cpu.ms].sort((a, b) => a - b)
  console.log(`\n=== ${name}: ${time.total.toFixed(2)} ms script, ${(mem.total / 1024).toFixed(0)} KB new, ${cpu.calls.toFixed(0)} draws, ${(cpu.tris / 1000).toFixed(0)}k triangles, ${cpu.uploads.toFixed(0)} uploads of ${(cpu.bytes / 1024).toFixed(0)} KB a frame; frames p50 ${s[s.length >> 1].toFixed(1)} p95 ${s[Math.floor(s.length * 0.95)].toFixed(1)} worst ${s[s.length - 1].toFixed(1)}`)
  for (const [k, t] of Object.entries(cpu.targets).sort((a, b) => b[1].tris - a[1].tris).slice(0, 6)) console.log(`    ${k}: ${(t.calls / FRAMES).toFixed(0)} draws, ${(t.tris / FRAMES / 1000).toFixed(1)}k triangles`)
  console.log(`    page: ${each('LayoutCount')} layouts of ${each('LayoutDuration', 1000)} ms, ${each('RecalcStyleCount')} style passes of ${each('RecalcStyleDuration', 1000)} ms a frame`)
  console.log('  triangles by object\n' + Object.entries(cpu.objects).sort((a, b) => b[1].tris - a[1].tris).slice(0, TOP).map(([k, t]) => `    ${(t.tris / FRAMES / 1000).toFixed(1).padStart(7)}k ${(t.calls / FRAMES).toFixed(1).padStart(6)} draws  ${k}`).join('\n'))
  console.log('  materials that look for their shader anew, times a frame\n' + Object.entries(cpu.relook).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([k, n]) => `    ${(n / FRAMES).toFixed(2).padStart(7)}  ${k}`).join('\n'))
  show('time by feature', time.feature, 'ms')
  show('time by file', time.file, 'ms')
  show('time by function', time.fn, 'ms')
  show('new memory by feature', mem.feature, 'B')
  show('new memory by function', mem.fn, 'B')
  if (errors.length) console.log('  errors', [...new Set(errors)].slice(0, 5))
  console.log(`  (${((Date.now() - began) / 1000).toFixed(0)} s)`)
  await page.close()
  return { name, script: time.total, garbage: mem.total, ...cpu, ms: undefined }
}

;(async () => {
  const server = await serve(0, ROOT)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-frame-rate-limit', '--disable-gpu-vsync'] })
  const all = []
  for (const name of (env.SCENES || 'city,defend,duel,siege').split(',')) all.push(await scene(browser, server.address().port, name))
  if (env.OUT) fs.writeFileSync(env.OUT, JSON.stringify(all, null, 1))
  await browser.close()
  server.close()
})()
