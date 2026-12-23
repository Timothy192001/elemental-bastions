// Pictures and numbers of Trial 2's bodies from tools/body-lab (dev server on PORT). Env: PORT (47321), OUT (shots),
// LABEL, BODIES (earth,water: the Trial captains; add v68), V68 (path of a character file: served in place of
// public/models/V68.glb without copying it into the project; "none" = answer 404, "html" = answer a web page),
// W / H of one picture (300x360), DOTS=1 marks where `bodyPart` says hands, feet, head and chest are, GAUGE=1 prints
// feet, hands and jumps of each move, QUERY (extra page address).
// Args: rows "body:move[@frames][/view][!left][;title]" (frames: 6,12,20 or +0.1 after the end; none = its marks), "--"
// starts another sheet, for example
//   node tools/shots/body-lab.cjs 'earth:splitstone' 'earth:dodge@3,14,25,31,+0.1!left' -- 'earth:stone-wall/left'
// Output <OUT>/body-<label>-<n>.jpg
const fs = require('fs')
const { chromium } = require('playwright')
;(async () => {
  const E = process.env
  const port = E.PORT || 47321
  const out = E.OUT || 'shots'
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 480 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  p.setDefaultTimeout(240000)
  if (E.V68) {
    await p.route('**/models/V68.glb', (r) =>
      E.V68 === 'none' ? r.fulfill({ status: 404, body: 'not here' })
        : E.V68 === 'html' ? r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>start page</title>' })
          : r.fulfill({ status: 200, contentType: 'model/gltf-binary', body: fs.readFileSync(E.V68) }))
  }
  await p.goto(`http://127.0.0.1:${port}/tools/body-lab/${E.QUERY || ''}`)
  await p.waitForFunction(() => window.ready, null, { timeout: 240000 })
  const bodies = (E.BODIES || 'earth,water').split(',')
  for (const k of bodies) {
    const said = await p.evaluate((k) => (k === 'v68' ? window.lab.v68() : window.lab.captain(k)), k)
    console.log(k, JSON.stringify(said))
  }
  const sheets = [[]]
  for (const a of process.argv.slice(2)) {
    if (a === '--') { sheets.push([]); continue }
    const [, body, move, frames, view, left, title] = /^([\w]+):([\w-]+)(?:@([^/!;]+))?(?:\/(\w+))?(!left)?(?:;(.*))?$/.exec(a)
    sheets[sheets.length - 1].push({
      body, move: move === 'guard' ? null : move, view: view || 'front', left: !!left, title,
      frames: frames && frames.split(',').map((f) => (f[0] === '+' ? f.slice(1) : Number(f))),
    })
  }
  let n = 0
  for (const rows of sheets) {
    if (!rows.length) continue
    if (E.GAUGE) for (const r of rows) if (r.move) console.log(r.body, r.move, r.left ? 'left' : '', JSON.stringify(await p.evaluate((r) => window.lab.gauge(r.body, r.move, r.left), r)))
    if (E.GAUGE === 'only') continue
    const url = await p.evaluate(([rows, o]) => window.lab.sheet(rows, o), [rows, { w: Number(E.W || 300), h: Number(E.H || 360), dots: !!E.DOTS, dist: E.DIST ? Number(E.DIST) : undefined }])
    const file = `${out}/body-${E.LABEL || 'a'}-${n++}.jpg`
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
    console.log(file)
  }
  console.log(JSON.stringify({ errors: errors.concat(await p.evaluate(() => window.lab.errors)) }))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
