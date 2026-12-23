// Online 1v1 in two real pages (needs `npm run server` and `npm run dev`): each bender's buttons are their own element's,
// and a jump is seen by both. (Two pages with the game behind them are too slow here to chain the three jumps:
// server/online.test.ts plays those over real sockets.) PASS or FAIL.
//   node tools/shots/online.cjs     PORT (47321)  A=earth B=water  SHOTS=<folder>
const { chromium } = require('playwright')
const env = process.env
let bad = 0
const say = (what, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what} ${note}`) }
const OWN = { earth: ['Earth', 'Stone'], water: ['Water', 'Ice'] }
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const pages = []
  for (const [i, el] of [env.A || 'earth', env.B || 'water'].entries()) {
    const p = await (await b.newContext({ viewport: i ? { width: 844, height: 390 } : { width: 1280, height: 800 }, hasTouch: !!i, isMobile: !!i })).newPage()
    p.on('pageerror', (e) => say('no page error', false, e.message))
    await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
    p.on('websocket', (w) => w.on('framereceived', (f) => { try { for (const e of JSON.parse(f.payload).ev || []) (p.seen ??= []).push(e) } catch {} }))
    pages.push({ p, el })
  }
  const open = async ({ p, el }) => {
    await p.goto(`http://127.0.0.1:${env.PORT || 47321}/`, { timeout: 120000 })
    await p.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 120000, polling: 200 })
    await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent === 'Online 1v1').click())
    await p.waitForSelector(`.ebi [data-el="${el}"]`, { timeout: 60000 })
    await p.evaluate((el) => document.querySelector(`.ebi [data-el="${el}"]`).click(), el)
  }
  await Promise.all(pages.map(open))
  await Promise.all(pages.map(({ p }) => p.evaluate(() => document.querySelector('.ebi [data-do=quick]').click())))
  await Promise.all(pages.map(({ p }) => p.waitForSelector('.ebi-tabs button', { state: 'attached', timeout: 30000 })))
  for (const { p, el } of pages) {
    const tabs = await p.evaluate(() => [...document.querySelectorAll('.ebi-tabs button')].map((x) => x.textContent))
    say(`${el}: only its own moves`, !OWN[el] || JSON.stringify(tabs) === JSON.stringify(OWN[el]), JSON.stringify([tabs, await p.evaluate(() => [...document.querySelectorAll('.ebi-move')].map((x) => x.textContent))]))
  }
  const [a, c] = pages.map((q) => q.p)
  const until = async (k) => { for (let i = 0; i < 100 && !(a.seen || []).some((e) => e.k === k); i++) await a.waitForTimeout(100) }
  await until('hajime')
  await a.keyboard.press('Space')
  await until('jump')
  await a.waitForTimeout(500)
  for (const p of [a, c]) say('the jump is seen', (p.seen || []).some((e) => e.k === 'jump' && e.by === 0), JSON.stringify((p.seen || []).map((e) => e.k)))
  if (env.SHOTS) for (const [i, { p }] of pages.entries()) await p.screenshot({ path: `${env.SHOTS}/online-${i}.png` })
  await b.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
