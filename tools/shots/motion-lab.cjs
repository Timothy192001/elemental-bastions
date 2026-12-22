// Filmstrips and foot measurements of the 100-clip motion library from tools/motion-lab (dev server on PORT).
// Env: PORT (47331), OUT (shots), LABEL, V68 (path of a character GLB: served in place of public/models/V68.glb),
// W / H of one picture (200x260), DIST (camera distance, 5.2 m), COST=1 (ms per tick), ROLES=1 (which clip plays what).
// Args, one row of pictures each:
//   body:script[@t,t,t][/view][!drive]     a scripted run (names: lab.ts SCRIPTS), times and view optional
//   body:=role-or-clip@t,t,t[/view]        a clip straight from the library, no blending
//   body:[{"s":1,"go":[0,1]},...]@t,t      a run written out as beats (JSON, see `Beat` in lab.ts)
//   body:?script[!drive]                   no pictures: how far planted feet slide, sink and hover
//   --                                     start another sheet
// body: earth fire water air (Trial captains), old:earth (the plain ones), v68. Views: front back left right three rear top.
//   node tools/shots/motion-lab.cjs earth:stand v68:stand -- 'earth:=earth.wall@0,.2,.4/left' 'earth:?run.f'
const fs = require('fs')
const { chromium } = require('playwright')
;(async () => {
  const E = process.env
  const port = E.PORT || 47331
  const out = E.OUT || 'shots'
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 480 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  p.setDefaultTimeout(240000)
  if (E.V68) await p.route('**/models/V68.glb', (r) => r.fulfill({ status: 200, contentType: 'model/gltf-binary', body: fs.readFileSync(E.V68) }))
  await p.goto(`http://127.0.0.1:${port}/tools/motion-lab/`)
  await p.waitForFunction(() => window.lab && window.lab.ready, null, { timeout: 120000 })
  const sheets = [[]]
  const asks = []
  for (const a of process.argv.slice(2)) {
    if (a === '--') { sheets.push([]); continue }
    const m = /^((?:old:)?\w+):([\s\S]*)$/.exec(a)
    if (!m) throw new Error(`what is ${a}`)
    let [, body, rest] = m
    const drive = /!drive$/.test(rest)
    rest = rest.replace(/!drive$/, '')
    let view
    let times
    const v = /\/(\w+)$/.exec(rest)
    if (v) { view = v[1]; rest = rest.slice(0, v.index) }
    const t = /@([\d.,\s]+)$/.exec(rest)
    if (t) { times = t[1].split(',').map(Number); rest = rest.slice(0, t.index) }
    if (rest[0] === '?') { asks.push({ body, script: rest[1] === '[' ? JSON.parse(rest.slice(1)) : rest.slice(1), drive }); continue }
    const row = { body, times, view, drive }
    if (rest[0] === '=') row.clip = rest.slice(1)
    else row.script = rest[0] === '[' ? JSON.parse(rest) : rest
    sheets[sheets.length - 1].push(row)
  }
  const bodies = new Set([...sheets.flat(), ...asks].map((r) => r.body))
  if (!bodies.size) bodies.add('earth')
  for (const k of bodies) console.log(k, JSON.stringify(await p.evaluate((k) => window.lab.body(k), k)))
  if (E.ROLES) for (const k of bodies) console.log(k, '\n' + (await p.evaluate((k) => window.lab.roles(k), k)).join('\n'))
  for (const a of asks) console.log(a.body, typeof a.script === 'string' ? a.script : 'run', JSON.stringify(await p.evaluate((a) => window.lab.gauge(a.body, a.script, a.drive), a)))
  let n = 0
  for (const rows of sheets) {
    if (!rows.length) continue
    const r = await p.evaluate(([rows, o]) => window.lab.sheet(rows, o), [rows, { w: Number(E.W || 200), h: Number(E.H || 260), dist: E.DIST ? Number(E.DIST) : undefined }])
    const file = `${out}/motion-${E.LABEL || 'a'}-${n++}.jpg`
    fs.writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64'))
    for (const s of r.said) console.log('  ' + s)
    console.log(file)
  }
  if (E.COST) for (const k of bodies) console.log('cost', k, JSON.stringify(await p.evaluate((k) => window.lab.cost(k), k)))
  console.log(JSON.stringify({ errors: errors.concat(await p.evaluate(() => window.lab.errors)) }))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
