# Third-party code licences

Code shipped in the game, and code-based tools used to make its files. Art and asset licences are in `CREDITS.md`.

## Shipped in the game

### three.js (MIT) — https://github.com/mrdoob/three.js
Includes its example add-ons used by the game (GLTFLoader, the meshopt decoder, post passes, SMAA, GTAO, SkeletonUtils,
BufferGeometryUtils).

```
The MIT License

Copyright © 2010-2024 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## Dev tools only (not shipped)

| Tool | Licence | Used for |
|---|---|---|
| glTF-Transform CLI (`npx @gltf-transform/cli@4`), https://github.com/donmccurdy/glTF-Transform | MIT | `tools/assets/process.mjs`: prune, weld, simplify, quantize, meshopt, webp |
| ImageMagick (`convert`, system tool) | ImageMagick licence (Apache-2.0 style) | Texture resizing to webp |
| Vite, TypeScript, Playwright | MIT / Apache-2.0 | Build, type checks, test pictures |
