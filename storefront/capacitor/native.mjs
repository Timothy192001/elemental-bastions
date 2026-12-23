// What capacitor.config.ts cannot say, written into the native projects after each sync. Doing it twice changes nothing;
// a file that does not look as expected stops the build instead of being half changed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function edit(file, change) {
  const was = readFileSync(file, 'utf8')
  const now = change(was)
  if (now !== was) writeFileSync(file, now)
}
function swap(text, rx, to, what) {
  if (!rx.test(text)) throw new Error(`Cannot find ${what}: Capacitor's project looks different now; see storefront/capacitor/native.mjs.`)
  return text.replace(rx, to)
}

/** Set a key in an Info.plist (its value as plist XML). */
export function plistSet(text, key, value) {
  const have = new RegExp(`(<key>${key.replace('~', '\\~')}</key>\\s*)(<(?:true|false)/>|<string>[^<]*</string>|<array>[\\s\\S]*?</array>)`)
  if (have.test(text)) return text.replace(have, `$1${value}`)
  return swap(text, /\n<\/dict>\s*<\/plist>\s*$/, `\n\t<key>${key}</key>\n\t${value}\n</dict>\n</plist>\n`, `the end of Info.plist (for ${key})`)
}

export function ios(root, { version, build }) {
  const way = (...w) => `<array>\n${w.map((x) => `\t\t<string>UIInterfaceOrientation${x}</string>\n`).join('')}\t</array>`
  edit(join(root, 'ios/App/App/Info.plist'), (t) => {
    const set = {
      UIStatusBarHidden: '<true/>',
      UIStatusBarStyle: '<string>UIStatusBarStyleLightContent</string>',
      UISupportedInterfaceOrientations: way('Portrait', 'LandscapeLeft', 'LandscapeRight'),
      'UISupportedInterfaceOrientations~ipad': way('Portrait', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight'),
      ITSAppUsesNonExemptEncryption: '<false/>', // nothing but the system's own HTTPS
      LSApplicationCategoryType: '<string>public.app-category.action-games</string>',
    }
    return Object.entries(set).reduce((s, [k, v]) => plistSet(s, k, v), t)
  })
  edit(join(root, 'ios/App/App.xcodeproj/project.pbxproj'), (t) =>
    swap(swap(t, /MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`, 'the version'), /CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`, 'the build number'))
}

export function android(root, { version, build }) {
  edit(join(root, 'android/app/src/main/AndroidManifest.xml'), (t) => {
    // every way up the player's own rotation lock allows
    let s = /android:screenOrientation=/.test(t)
      ? t.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="fullUser"')
      : swap(t, /(<activity\b)/, '$1\n            android:screenOrientation="fullUser"', 'the activity')
    if (!/android:appCategory=/.test(s)) s = swap(s, /(<application\b)/, '$1\n        android:appCategory="game"', 'the application')
    return s
  })
  edit(join(root, 'android/app/build.gradle'), (t) =>
    swap(swap(t, /versionCode \d+/, `versionCode ${build}`, 'versionCode'), /versionName "[^"]*"/, `versionName "${version}"`, 'versionName'))
  const colour = join(root, 'android/app/src/main/res/values/ic_launcher_background.xml')
  if (existsSync(colour)) edit(colour, (t) => swap(t, /(<color name="ic_launcher_background">)[^<]*/, '$1#14110E', 'the icon\'s ground'))
}
