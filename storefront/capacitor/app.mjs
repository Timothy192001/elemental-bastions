// The game as an iPhone or Android app, in one go (`npm run ios`, `npm run android`, `npm run android:release` here):
// store build -> dist/ -> native project (made the first time) -> icons, full screen, versions -> Xcode / Android Studio.
//   --app-version 1.2.0   shown to players (without it: package.json here)
//   --build 7             the stores want a higher number for every upload (without it: 1)
//   --no-open             stop once the project is ready
//   --release             Android: a signed .aab for Google Play, from the key named in EB_KEYSTORE, EB_KEYSTORE_PASS,
//                         EB_KEY_ALIAS and EB_KEY_PASS
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { check, mb, options, stage } from '../stage.mjs'
import { drawInto } from './icons.mjs'
import * as native from './native.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const what = process.argv[2]
const opt = options(process.argv.slice(3))
const stop = (why) => {
  console.error(why)
  process.exit(1)
}
if (!['stage', 'ios', 'android'].includes(what)) stop('Usage: node app.mjs stage | ios | android [--release] [--app-version 1.2.0] [--build 7] [--no-open]')

const version = String(opt['app-version'] ?? JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).version)
const build = String(opt.build ?? 1)
if (!/^\d+(\.\d+){1,2}$/.test(version)) stop(`--app-version ${version}: write it like 1.2.0`)
if (!/^[1-9]\d*$/.test(build)) stop(`--build ${build}: a whole number from 1`)
const KEY = ['EB_KEYSTORE', 'EB_KEYSTORE_PASS', 'EB_KEY_ALIAS', 'EB_KEY_PASS']
if (opt.release) {
  if (what !== 'android') stop('--release is for Android; Xcode signs and sends the iPhone app (Product, Archive).')
  const none = KEY.filter((k) => !process.env[k])
  if (none.length) stop(`--release needs your upload key: set ${none.join(', ')}.`)
}

const cli = join(HERE, 'node_modules/@capacitor/cli/bin/capacitor')
if (!existsSync(cli) && what !== 'stage') {
  console.log('Installing Capacitor (npm ci) ...')
  execFileSync('npm', ['ci'], { cwd: HERE, stdio: 'inherit', shell: process.platform === 'win32' })
}
const cap = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: HERE, stdio: 'inherit' })

stage(join(HERE, 'dist'), { reuse: !!opt.reuse })
const r = check(join(HERE, 'dist'))
if (r.bad.length) stop(`The build is not fit for an app:\n${r.bad.map((b) => `  - ${b}`).join('\n')}`)
console.log(`dist/: ${r.files.length} files, ${mb(r.bytes)}`)

if (what !== 'stage') {
  if (!existsSync(join(HERE, what))) cap('add', what)
  else cap('sync', what)
  native[what](HERE, { version, build })
  console.log(`${drawInto(what, HERE, readFileSync)} icons and splash pictures drawn; version ${version}, build ${build}.`)
  if (opt.release) {
    const [store, storePass, alias, keyPass] = KEY.map((k) => process.env[k])
    cap('build', 'android', '--androidreleasetype', 'AAB', '--keystorepath', store, '--keystorepass', storePass, '--keystorealias', alias, '--keystorealiaspass', keyPass)
  } else if (!opt['no-open']) cap('open', what)
}
