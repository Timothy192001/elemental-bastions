// Filmstrips of the drawn fighters without the feature (upper row) and with it (lower row), one picture a faction.
// Needs `npm run dev`. env: PORT (47321), OUT (shots), VIEW (three), ONLY=flame|tide|stone|gale
//   node src/features/hero-combat-telegraph-poses/lab/strip.cjs
const fs = require('fs')
const { chromium } = require('playwright')
const E = process.env
const out = E.OUT || 'shots'
// each faction's own blow on the game's clock: the cast begins at 0.8 s and lands `lead` later
const LEAD = 0.42
const CAST = { flame: ['robe_fire', 'Kata_Palm'], tide: ['robe_water', 'Kata_Sweep'], stone: ['robe_stone', 'Kata_GroundWave'], gale: ['robe_air', 'Kata_Sweep'] }
const TIMES = [0.78, 0.98, 1.1, 1.22, 1.3, 1.42, 1.56, 1.8, 2.3]
;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 480 } })
  p.setDefaultTimeout(90000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.goto(`http://127.0.0.1:${E.PORT || 47321}/tools/motion-lab/`)
  await p.waitForFunction(() => window.lab && window.lab.ready)
  for (const [name, [body, cast]] of Object.entries(CAST)) {
    if (E.ONLY && E.ONLY !== name) continue
    const url = await p.evaluate(async ([body, cast, lead, times, view]) => {
      const { createTelegraphPoses } = await import('/src/features/hero-combat-telegraph-poses/register.ts')
      await window.lab.body(body)
      const row = { body, times, view, drive: true, script: [{ s: 0.8, ready: 1 }, { s: 1.7, state: { cast, castLead: lead } }] }
      const [w, h] = [230, 280]
      const shot = async (title) => {
        const i = new Image()
        i.src = window.lab.sheet([{ ...row, title }], { w, h, dist: 4.6 }).url
        await i.decode()
        return i
      }
      const before = await shot('before')
      const off = createTelegraphPoses().mount({})
      const after = await shot('after')
      off()
      const c = Object.assign(document.createElement('canvas'), { width: before.width, height: h * 2 })
      const g = c.getContext('2d')
      g.drawImage(before, 0, 0)
      g.drawImage(after, 0, h)
      return c.toDataURL('image/jpeg', 0.85)
    }, [body, cast, LEAD, TIMES, E.VIEW || 'three'])
    fs.writeFileSync(`${out}/telegraph-${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
    console.log(`${out}/telegraph-${name}.jpg`)
  }
  console.log(JSON.stringify({ errors: errors.concat(await p.evaluate(() => window.lab.errors)) }))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
