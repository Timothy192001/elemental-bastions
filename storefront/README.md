# Selling Elemental Bastions

One command for each store, from the repository's root. Each builds the game fresh, leaves development files out, checks
the result and stops with a plain message if something would break there. Nothing in `src/`, `public/` or `dist/` is
touched. You need Node 22 or newer; packages install themselves the first time.

| Store | Command | What you get |
| --- | --- | --- |
| iOS App Store | `npm --prefix storefront/capacitor run ios` | The Xcode project, open and ready (a Mac with Xcode) |
| Google Play | `npm --prefix storefront/capacitor run android:release` | A signed `.aab` (Android Studio or its SDK, and your key) |
| CrazyGames | `node storefront/web-portals/package-web-portal.mjs --portal crazygames` | `storefront/web-portals/dist-portal.zip` with their SDK |
| Poki | `node storefront/web-portals/package-web-portal.mjs --portal poki` | the same with Poki's SDK |
| itch.io | `node storefront/web-portals/package-web-portal.mjs --portal itch` | the same without any SDK |

**Before anything is sent:** the words in `docs/ip-audit/IP_AUDIT.md`, section 1, and the open questions in
`docs/LICENSES.md`. Texts to paste into the forms: `web-portals/store-listing.json` (fill in the `TODO`s).

## iOS App Store

1. `npm --prefix storefront/capacitor run ios`
2. In Xcode, once: target App, Signing & Capabilities, your team.
3. Product, Archive, then Distribute App.

For the next upload raise the build number: `npm --prefix storefront/capacitor run ios -- --app-version 1.0.1 --build 2`.

## Google Play

Make an upload key once, and keep it and its passwords safe and out of git:

```bash
keytool -genkeypair -v -keystore ~/eb-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

Set `EB_KEYSTORE` (the full path), `EB_KEYSTORE_PASS`, `EB_KEY_ALIAS` and `EB_KEY_PASS`, then:

```bash
npm --prefix storefront/capacitor run android:release -- --app-version 1.0.0 --build 1
```

To look at it in Android Studio first, without a key: `npm --prefix storefront/capacitor run android`.

## What the app is

`capacitor/capacitor.config.ts`: `com.elementalbastions.app`, web files from `storefront/capacitor/dist`, status and
navigation bars hidden, a dark splash with the star until the game's own loading screen is there. What Capacitor has no
setting for (portrait and landscape, version numbers, the hidden bar at launch, icons) `native.mjs` and `icons.mjs` write
into the projects each time. `ios/` and `android/` are made, not kept in git; `storefront/.gitignore` says what to do if
you start changing them by hand.

Capacitor is version 8, not 9: 9 needs Node 24, and this project builds on 22. Version 8 targets Android 16 (API 36),
which Google Play asks of new apps since 31 August 2026.

## Portals: the SDK, adverts and PR #51

With `--portal crazygames` or `poki` the zip loads that SDK and `portal-bridge.js`, which tells it when loading is done
and when play starts and stops (also for the pause menu). It watches the page, so the game's code knows nothing of it.

Rewarded videos are PR #51's (`src/shop/adapters.ts`) and stay shut until the game opens them. Once #51 is in, these
lines in `src/main.ts` do it, and do nothing outside a portal:

```ts
import { crazyAds, pokiAds, setAds, type CrazySdk, type PokiSdk } from './shop/adapters.ts'
const portal = (window as { EB_PORTAL?: { name: string; ready: Promise<unknown> } }).EB_PORTAL
void portal?.ready.then((sdk) => setAds(portal.name === 'poki' ? pokiAds(sdk as PokiSdk) : crazyAds(sdk as CrazySdk))).catch(() => {})
```

The game must also go quiet and stand still while a video plays; #51 leaves that to do. For AdMob in the apps add a
Capacitor AdMob plugin to `capacitor/package.json` and hand it to #51's `bridgeAds`. Then change the privacy part of the
listing: with adverts, "collects nothing" is no longer true.

## Limits

Read on 23 December 2026 from search results; the portals' own pages could not be opened. Look again before sending.

| | Limit | The game today |
| --- | --- | --- |
| CrazyGames | 50 MB first download, 250 MB in all, 1,500 files; 50 MB in all without the SDK ([docs](https://docs.crazygames.com/requirements/intro/)) | About 45 MB with a first match, 166 MB, 382 files. **Fits, with little room in the first download; only with the SDK** |
| Poki | Advises about 5 MB first and 8 to 10 MB in all ([guide](https://developers.poki.com/guide/web-game-engines)) | **Far over.** Speak to them first; most of it is `public/models/forge` (character files of 6 to 8 MB each) |
| itch.io | 1,000 files, 500 MB unpacked, 200 MB a file ([docs](https://itch.io/docs/creators/html5)) | 381 files, 166 MB, largest 7.8 MB. Fits. Tick "This file will be played in the browser" and "Mobile friendly", 1280 x 720, fullscreen button |
| Google Play | 200 MB download for the base module, as far as known; not confirmed | The web files alone are 131 MB packed. Should fit |

## Left out of every store build

- `models/*_Male_01_samurai.glb` (about 11 MB): nobody has written down where they come from. They are only a last
  resort if the other characters fail to load; the game then shows its simple figures.
- The offline cache (`sw.js`): portals and apps hold the files themselves, and a cache would show old files after an
  update. A stand-in takes its place that only removes itself.
- READMEs, source maps and hidden files. Credits stay, and `THIRD-PARTY-NOTICES.txt` gathers them all.

Online 1v1 is off unless `VITE_DUEL_SERVER` is set. If you set it, the check stops the build for naming another host:
that server must then be allowed in `stage.mjs`, by the portal, and in the privacy text.

## Checked, and not

- **Run:** the zips from a sub-folder in headless Chromium at phone size, up to a running duel, with stand-ins for both
  SDKs: no missing file, no other host, no error; loading, start, pause and resume reported in order.
- **Made and read:** both native projects, twice over (nothing changes the second time).
- **Not done:** compiling in Xcode or Gradle, a real phone, signing, a live SDK, any portal's own upload check.

Tests: `node --test storefront/stage.test.mjs`
