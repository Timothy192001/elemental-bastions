// The guard in the image pipeline's first pass, as shader text (README.md). Pure: text in, text out.

/** What the heat shimmer, the first pass over the drawn scene on Medium and High, ends with. */
export const LAST = 'gl_FragColor = texture2D(tDiffuse, vUv + off);'

// (asked of the bits: a graphics driver may take `x != x` and `isnan` for never true, and leave them out)
const BROKEN = /* glsl */ `
    bool enbBroken(vec4 c) {
      return any(equal(floatBitsToUint(c) & uvec4(0x7f800000u), uvec4(0x7f800000u)));
    }
`

const MEND = /* glsl */ `
      if (enbBroken(gl_FragColor)) {
        vec2 enbPx = 1.0 / vec2(textureSize(tDiffuse, 0));
        vec4 enbSum = vec4(0.0);
        float enbN = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec4 c = textureLod(tDiffuse, vUv + off + vec2(x, y) * enbPx, 0.0);
          if (enbBroken(c)) continue;
          enbSum += c;
          enbN += 1.0;
        }
        gl_FragColor = enbN > 0.0 ? enbSum / enbN : vec4(0.0, 0.0, 0.0, 1.0);
      }`

/** The pass with the guard at its end: a pixel that is no number, or without end, takes the colour of those round it.
 *  Text that already has it, or that ends in another way, comes back as it was. */
export function guarded(fragment: string): string {
  if (fragment.includes('enbBroken') || fragment.split(LAST).length !== 2 || !fragment.includes('void main() {')) return fragment
  return fragment.replace('void main() {', () => `${BROKEN}    void main() {`).replace(LAST, () => LAST + MEND)
}
