# Visual critic

Run from the repository root with Node 22, npm and headless Chromium. The tool uses SwiftShader, a local build and disposable browser contexts. No game server or API key is required.

```sh
npm ci
npm run build
npm i --no-save playwright && npx playwright install --with-deps chromium
node tools/visual-critic/capture.mjs
```

The temporary Playwright install leaves `package.json` unchanged. The script looks for `playwright`, then `playwright-core`, then `PLAYWRIGHT_MODULE` and known local paths. If bundled Chromium cannot launch, it tries `CHROME_PATH` or `/usr/bin/google-chrome`.

## Focused checks

```sh
node tools/visual-critic/capture.mjs --sizes phone-landscape --views modes --strict
node tools/visual-critic/capture.mjs --root dist --port 47430 --out tools/visual-critic/out/city --views base,defense --timeout-scale 2
```

By default the script serves `dist/` on an available port at `127.0.0.1`. If the runner denies loopback with `EPERM`, Playwright serves the same local files through request interception. Chromium must still be able to launch.

The script captures `menu,modes,base,defense,duel` on `phone-landscape` (844×390), `phone-portrait` (390×844) and `desktop` (1280×720). Both phone presets emulate touch. Increase `--timeout-scale` on slow runners.

## Results

`--out` overrides `OUT`, which defaults to the ignored `tools/visual-critic/out/` folder. Open `report.md` for the table and linked `<size>-<screen>.png` files. Use `report.json` for CSS pixel boxes, overlap areas, console errors, failed request URLs, skip reasons and available renderer counts. A skipped screen includes a diagnostic PNG when the page still responds. Use [rubric.md](rubric.md) for visual grading.

An overlap requires more than 2 CSS pixels on both axes and more than 4% of the smaller box. The detector samples the visible part of each control, including near its edges. Fully offscreen controls produce geometry warnings only. Partial clipping and touch targets narrower or shorter than 32 CSS pixels are also warnings.

| Exit | Meaning |
| --- | --- |
| 0 | Capture completed. Findings are advisory by default. |
| 1 | `--strict` found overlaps, uncaught page errors or console errors. |
| 2 | Setup or execution failed, such as a missing build or browser. |

The [PR gate](../../.github/workflows/pr-gate.yml) runs on pull requests to `main` and manual dispatch. It checks types, builds and tests, then installs Playwright without saving dependencies and captures the existing build. After a successful build it attempts to upload `visual-critic-out` even if tests or capture fail. Capture is advisory. Download the artifact from the Actions run to inspect it.
