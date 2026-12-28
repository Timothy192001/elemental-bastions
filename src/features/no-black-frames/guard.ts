// The two pieces of three.js's shaders that keep one lost pixel from blackening the page (README.md). Pure text.

export const GUARD = {
  /** how much of its own colour a pixel shows whose light came out as no number: about what a surface in shade does */
  shade: 0.25,
  /** the brightest a pixel may be; half floats end at 65,504, and past them lies infinity */
  most: 60000,
}

const LAST = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
const READ = 'vec4 texel = texture2D( tDiffuse, vUv );'

/** `opaque_fragment`, where every built-in material writes its colour: a colour that is no number never leaves it. */
export function guardLight(chunk: string): string {
  if (!chunk.includes(LAST)) return chunk
  const most = GUARD.most.toFixed(1)
  return chunk.replace(LAST, /* glsl */ `vec3 ebWhole = outgoingLight;
if ( any( isnan( ebWhole ) ) || any( isinf( ebWhole ) ) ) ebWhole = diffuseColor.rgb * ${GUARD.shade.toFixed(3)};
if ( any( isnan( ebWhole ) ) || any( isinf( ebWhole ) ) ) ebWhole = vec3( 0.0 );
gl_FragColor = vec4( min( ebWhole, vec3( ${most} ) ), diffuseColor.a );`)
}

/** The glow's first step, which picks the bright pixels: materials with shaders all of their own are caught here. */
export function guardGlow(shader: string): string {
  if (!shader.includes(READ) || shader.includes('isnan')) return shader
  return shader.replace(READ, /* glsl */ `${READ}
			if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 );`)
}
