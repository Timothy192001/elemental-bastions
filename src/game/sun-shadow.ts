// Sun shadows (look plan Step 7). Pure maths, no Three.js, so it can be tested.
//
// The one shadow map covers a box round what the player sees, not a big square round the player:
// it sits a little ahead of the player along the camera's view, and it is smaller than before, so the
// same map gives sharper shadows near the captain. Its centre is snapped to whole shadow-map texels in
// the sun's own view, so the shadows' edges do not crawl while the player runs.
// On Low (no shadow map) every fighter gets a soft blob shadow instead (`blobLook`).

type V3 = { x: number; y: number; z: number }

export const SUN_SHADOW = {
  /** half the box's side (m) while playing, on a computer and on a touch phone (42 for both, then 32 / 28: its far edge
   *  now fades out, `softenShadows`, so it can be smaller and a seventh sharper without a line across the field) */
  span: 28,
  spanPhone: 25,
  /** the box's centre is pushed this far (m) ahead of the player along the camera's view */
  ahead: 12,
  /** a duel's box (two fighters, close): tighter, so crisper, and further ahead */
  duel: { span: 20, spanPhone: 18, ahead: 10 },
  /** menu and intro: a wide box round the middle of the map */
  wide: 110,
  /** blob shadows (Low): radius (m) of a standing fighter of size 1, darkness, and how they fade in the air */
  blob: { radius: 0.7, alpha: 0.72, fadeHeight: 3.5, grow: 0.35 },
  /** look plan Step 16.2: with real shadows on, a smaller, fainter contact shadow right under the feet
   *  (where the shadow map is too coarse to ground a fighter); gone once the feet leave the ground */
  contact: { radiusK: 0.78, alpha: 0.49, fadeHeight: 1.2 },
}

/** Where the shadow box is centred: ahead of the player along the camera's forward (sin yaw, cos yaw). */
export function shadowCentre(px: number, pz: number, camYaw: number, ahead = SUN_SHADOW.ahead): { x: number; z: number } {
  return { x: px + Math.sin(camYaw) * ahead, z: pz + Math.cos(camYaw) * ahead }
}

/** The sun's view axes: `right` and `up` across the shadow map (both at right angles to `dir`). */
export function sunAxes(dir: V3): { right: V3; up: V3 } {
  // right = dir x world-up (or x if the sun is straight overhead), up = right x dir
  let rx = dir.z
  let ry = 0
  let rz = -dir.x
  let l = Math.hypot(rx, ry, rz)
  if (l < 1e-6) {
    rx = 1
    rz = 0
    l = 1
  }
  rx /= l
  rz /= l
  const ux = ry * dir.z - rz * dir.y
  const uy = rz * dir.x - rx * dir.z
  const uz = rx * dir.y - ry * dir.x
  const ul = Math.hypot(ux, uy, uz)
  return { right: { x: rx, y: ry, z: rz }, up: { x: ux / ul, y: uy / ul, z: uz / ul } }
}

/**
 * Move `p` the least amount so it sits on a whole texel of a shadow map `size` texels across a box
 * `2 * span` m wide, as the sun sees it. Moving along the sun's direction changes nothing on the map,
 * so only the two sideways parts are rounded.
 */
export function snapToTexel(p: V3, dir: V3, span: number, size: number): V3 {
  const texel = (2 * span) / size
  const { right, up } = sunAxes(dir)
  const r = p.x * right.x + p.y * right.y + p.z * right.z
  const u = p.x * up.x + p.y * up.y + p.z * up.z
  const dr = Math.round(r / texel) * texel - r
  const du = Math.round(u / texel) * texel - u
  return { x: p.x + right.x * dr + up.x * du, y: p.y + right.y * dr + up.y * du, z: p.z + right.z * dr + up.z * du }
}

/** A blob shadow's radius (m) and darkness (0..1) for a fighter of `size` standing `height` m above the ground. */
export function blobLook(size: number, height: number, contact = false): { radius: number; alpha: number } {
  const b = SUN_SHADOW.blob
  const c = SUN_SHADOW.contact
  const h = Math.max(0, height)
  const k = Math.max(0, 1 - h / (contact ? c.fadeHeight : b.fadeHeight))
  const radius = b.radius * size * (1 + b.grow * (1 - k)) * (contact ? c.radiusK : 1)
  return { radius, alpha: (contact ? c.alpha : b.alpha) * k * k }
}

/** How the sun's shadow is read (`softenShadows`). */
export const SHADOW_READ = {
  /** the last part of the box over which a shadow fades out (1 = at the edge) */
  fade: 0.9,
  /** a steep face is moved off itself at most this many times as far as flat ground */
  steep: 2,
}

/**
 * three.js's shadow code with two things put right, for every material and every sun (pure text; shadow-read.ts puts it in
 * once, before anything is compiled, so no program is made anew in a match):
 * - the shadow box ended in a straight cut across the field. Its last part fades out.
 * - every surface was moved off itself by one length. What stops a face from striping itself depends on how the sun
 *   grazes it: flat ground keeps the length it is given, a wall the sun only brushes gets more, one that faces the sun gets
 *   next to none, so shadows on it start where they are cast.
 */
export function softenShadows(vertex: string, fragment: string): { vertex: string; fragment: string } {
  const move = 'worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );'
  const end = 'return mix( 1.0, shadow, shadowIntensity );'
  const at = fragment.indexOf(end)
  // (another three.js: leave its shadows as they come)
  if (!vertex.includes(move) || at < 0) return { vertex, fragment }
  const graze = 'sqrt( max( 1.0 - ebFace * ebFace, 0.0 ) / max( 1.0 - ebSun.y * ebSun.y, 0.04 ) )'
  return {
    vertex: vertex
      .replace('vec4 shadowWorldPosition;', 'vec4 shadowWorldPosition;\n\tvec3 ebSun;\n\tfloat ebFace;')
      .replace(
        `shadowWorldPosition = ${move}`,
        `ebSun = normalize( vec3( directionalShadowMatrix[ i ][ 0 ][ 2 ], directionalShadowMatrix[ i ][ 1 ][ 2 ], directionalShadowMatrix[ i ][ 2 ][ 2 ] ) );
			ebFace = dot( shadowWorldNormal, ebSun );
			ebFace = ${graze};
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias * min( ebFace * max( ebFace, 1.0 ), ${SHADOW_READ.steep.toFixed(1)} ), 0 );`,
      ),
    fragment:
      fragment.slice(0, at) +
      `vec2 ebEdge = abs( shadowCoord.xy * 2.0 - 1.0 );
		shadow = mix( shadow, 1.0, smoothstep( ${SHADOW_READ.fade.toFixed(2)}, 0.99, max( ebEdge.x, ebEdge.y ) ) );
		` +
      fragment.slice(at),
  }
}
