// City QA from the command line. Starts its own dev server; needs Playwright.
//   node src/bases/city-expansion/city-qa-harness/lab/run.cjs [options]
//   --out <dir>          report.md, report.json (default: a new folder in the system's temporary one)
//   --shots              every view as a jpg beside them
//   --sources kits,growing,control   --factions tide,stone   --tiers 1,5   --seed 7
//   --need-timing        without a verdict on frame time (a software renderer) it ends with 2
//   --gpu                use the machine's own graphics card, in a window
// Ends with 0: passed, 1: a check failed, 2: a city is missing or has no verdict, 3: the harness itself broke.
const fs = require('fs')
const os = require('os')
const path = require('path')
const { pathToFileURL } = require('url')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../../../../..')
const args = process.argv.slice(2)
const has = (name) => args.includes(`--${name}`)
const value = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const list = (name) => value(name)?.split(',')

async function main() {
  const out = path.resolve(value('out') ?? fs.mkdtempSync(path.join(os.tmpdir(), 'city-qa-')))
  fs.mkdirSync(out, { recursive: true })
  const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href)
  const server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error', server: { port: 0, strictPort: false, host: '127.0.0.1', hmr: false } })
  let browser
  try {
    await server.listen()
    const { port } = server.httpServer.address()
    browser = await chromium.launch(
      has('gpu') ? { headless: false } : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
    )
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(0)
    page.on('console', (m) => { if (m.text().startsWith('[city-qa]')) console.log(m.text().slice(10)) })
    page.on('pageerror', (e) => console.error('page error:', e.message))
    await page.goto(`http://127.0.0.1:${port}/src/bases/city-expansion/city-qa-harness/lab/`)
    await page.waitForFunction(() => window.cityQa, null, { timeout: 60000 })
    const { report, text } = await page.evaluate((ask) => window.cityQa.run(ask), {
      sources: list('sources'), factions: list('factions'), tiers: list('tiers')?.map(Number),
      seed: value('seed') === undefined ? undefined : Number(value('seed')), shots: has('shots'),
    })
    fs.writeFileSync(path.join(out, 'report.md'), text)
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2))
    for (const name of await page.evaluate(() => Object.keys(window.cityQa.pictures))) {
      const url = await page.evaluate((n) => window.cityQa.pictures[n], name)
      fs.writeFileSync(path.join(out, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    }
    console.log(`\n${text}\nWritten to ${out}`)
    if (report.verdict === 'fail') return 1
    return report.verdict === 'incomplete' || (has('need-timing') && !report.timingJudged) ? 2 : 0
  } finally {
    await browser?.close()
    await server.close()
  }
}

main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(3) })
