// Pictures of the four, with the dev server running:
//   node src/bases/city-expansion/courtyard-centerpieces/lab/shots.cjs <out dir>
// Env: PORT, QUALITY, NIGHT=1, CITY=1, GRADE, VIEWS=front,near, ONLY=tide, W, H, AFTER (seconds), TAG. One row a view, one column a faction.
const { chromium } = require('playwright')
const path = require('path')
;(async () => {
  const out = process.argv[2] || 'shots'
  const { PORT = 47321, QUALITY = 'high', NIGHT = '0', CITY = '0', GRADE = '3', VIEWS = 'front', ONLY = 'tide,stone,flame,gale', W = 620, H = 720, AFTER = 4, TAG = 'sheet' } = process.env
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 900, height: 700 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !m.text().includes('ReadPixels') && errors.push(m.text().slice(0, 900)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/courtyard-centerpieces/lab/?still=1&quality=${QUALITY}&night=${NIGHT}&city=${CITY}&grade=${GRADE}`)
  await p.waitForFunction(() => window.ready, null, { timeout: 240000 })
  const [url, numbers] = await p.evaluate(async ({ views, only, W, H, AFTER }) => {
    const s = document.createElement('canvas')
    s.width = W * only.length
    s.height = H * views.length
    const g = s.getContext('2d')
    const numbers = {}
    window.lab.size(W, H)
    for (const [c, faction] of only.entries()) {
      const t = performance.now()
      const ready = window.lab.show({ faction })
      const ms = Math.round(performance.now() - t)
      await ready
      window.lab.frame(AFTER)
      for (const [r, v] of views.entries()) {
        window.lab.look(v)
        window.lab.frame(0.1)
        g.drawImage(document.querySelector('canvas'), c * W, r * H, W, H)
      }
      numbers[faction] = { ...window.lab.piece.info(), buildMs: ms, drawn: window.lab.calls() }
    }
    return [s.toDataURL('image/jpeg', 0.88), numbers]
  }, { views: VIEWS.split(','), only: ONLY.split(','), W: +W, H: +H, AFTER: +AFTER })
  const file = path.join(out, `${TAG}.jpg`)
  require('fs').mkdirSync(out, { recursive: true })
  require('fs').writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
  console.log(file, JSON.stringify(numbers, null, 1), JSON.stringify({ errors }, null, 1))
  await b.close()
})()
