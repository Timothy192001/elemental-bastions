// Light for the fighters alone (character-forge's runtime/src/studio.ts, as a shader layer): a soft fill beside the
// camera that looks in under a hood, a crisp rim from behind on the side away from the sun, and a weaker one across from
// it. They stand where a photographer would put lamps, so they go round with the camera; the sun stays what it is. There
// are no lamps in the scene: another light would compile every shader of the game again. Uniforms only.
//
// How strong they are comes from what is behind a fighter: a dark ground and a dark sky (ash, night, dusk) ask for a
// brighter edge, snow and a midday coast for less of it, or the clothes would wash out. New maps need nothing set.
import * as THREE from 'three'

type RGB = [number, number, number]

/** What the light is worked out from (the fields of sky.ts's `SkyLook`). */
export interface LightFrom {
  sunColor: number
  sunIntensity: number
  sunElevation: number
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  fogColor: number
  exposure: number
}

export const LIGHT = {
  /** the lamps as shares of the key's strength, before a bright backdrop and before a dark one */
  rim: [0.26, 1.5] as const,
  kick: [0.1, 0.5] as const,
  fill: [0.14, 0.2] as const,
  /** the key's strength a figure is exposed for: the sun's, drawn half way to this (at exposure 1) */
  key: 3.2,
  /** what counts as a dark and as a bright backdrop (0..1 on the screen) */
  dark: 0.1,
  bright: 0.46,
  /** how far the lamps' colours stand apart from white */
  tint: 0.55,
  /** seconds in which it follows the ground a fighter walks over */
  ease: 0.8,
  /** beyond this (m) a figure is too small for it */
  far: 60,
}

const lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const hex = (h: number): RGB => [lin(((h >> 16) & 255) / 255), lin(((h >> 8) & 255) / 255), lin((h & 255) / 255)]
export const luminance = (c: RGB): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** a colour's hue at luminance 1, drawn towards white */
const hue = (c: RGB, k: number): RGB => {
  const l = Math.max(1e-4, luminance(c))
  return c.map((v) => mix(1, Math.min(2.5, v / l), k)) as RGB
}

/** How bright what is behind and under a fighter is on the screen (0..1): the sky's haze, and more than that the ground they stand on, in its light (what is near them is like it). */
export function backdrop(look: LightFrom, ground: number = look.hemiGround): number {
  const sun = look.sunIntensity * Math.sin((look.sunElevation * Math.PI) / 180)
  const lit = (luminance(hex(ground)) * (sun + look.hemiIntensity) * look.exposure) / Math.PI
  return 0.3 * luminance(hex(look.fogColor)) + 0.7 * Math.min(1, lit)
}

export interface FighterLight {
  rim: RGB
  kick: RGB
  fill: RGB
}

/** The three lamps for a sky and the ground under the fighter (its painted colour). */
export function fighterLight(look: LightFrom, ground: number = look.hemiGround): FighterLight {
  const L = LIGHT
  const dark = 1 - smooth(L.dark, L.bright, backdrop(look, ground))
  const key = (look.sunIntensity + L.key / look.exposure) / 2
  const warm = hue(hex(look.sunColor), L.tint)
  const cool = hue(hex(look.hemiSky), L.tint)
  // the rim is the colour the backdrop is not: cool before warm haze, the sun's own before a blue one
  const fog = hex(look.fogColor)
  const w = smooth(-0.35, 0.35, (fog[0] - fog[2]) / Math.max(1e-3, fog[0] + fog[2]))
  const out = (from: RGB, to: RGB, t: number, k: number): RGB => from.map((v, i) => mix(v, to[i], t) * k * key) as RGB
  return {
    rim: out(warm, cool, w, mix(L.rim[0], L.rim[1], dark)),
    kick: out(cool, warm, w, mix(L.kick[0], L.kick[1], dark)),
    fill: out(cool, warm, 0.55, mix(L.fill[0], L.fill[1], dark)),
  }
}

// ---- the game's side ----

const U = { uFlRim: { value: new THREE.Vector3() }, uFlKick: { value: new THREE.Vector3() }, uFlFill: { value: new THREE.Vector3() } }
export const fighterLightUniforms = (): typeof U => ({ ...U })

let sky: LightFrom | null = null
let floor = -1

function set(k: number): void {
  if (!sky) return
  const l = fighterLight(sky, floor < 0 ? undefined : floor)
  U.uFlRim.value.lerp(V.fromArray(l.rim), k)
  U.uFlKick.value.lerp(V.fromArray(l.kick), k)
  U.uFlFill.value.lerp(V.fromArray(l.fill), k)
}
const V = new THREE.Vector3()

/** A new sky (time of day, weather, map): at once. Gives back what puts the one before in its place again. */
export function lightFighters(look: LightFrom, ground = -1): () => void {
  const was = sky
  const wasFloor = floor
  sky = look
  floor = ground
  set(1)
  return () => {
    if (was) lightFighters(was, wasFloor)
  }
}

/** The character designer's own room: its lamps are what these are worked out from. */
export const STUDIO: LightFrom = { sunColor: 0xfff0dc, sunIntensity: 2.5, sunElevation: 45, hemiSky: 0xdfe8ff, hemiGround: 0x4a4238, hemiIntensity: 0.75, fogColor: 0x1c2024, exposure: 1 }

/** Each frame: `ground`, the painted colour under the player. */
export function followGround(ground: number, dt: number): void {
  floor = ground
  set(1 - Math.exp(-Math.max(0, dt) / LIGHT.ease))
}

/** For tests and the lab: the lamps as they are now. */
export const lightNow = (): FighterLight => ({ rim: U.uFlRim.value.toArray() as RGB, kick: U.uFlKick.value.toArray() as RGB, fill: U.uFlFill.value.toArray() as RGB })

// ---- the shader ----

export const FIGHTER_LIGHT_HEAD = /* glsl */ `
#define EB_FIGHTER_LIGHT
uniform vec3 uFlRim, uFlKick, uFlFill;
`

/** After three's own lights: each lamp through the material's own light function, so cloth, skin, steel and lacquer each
 *  answer it their way. In the camera's space: x right, y up, z towards it. */
export const FIGHTER_LIGHT_FRAG = /* glsl */ `
if ( vViewPosition.z < ${LIGHT.far.toFixed(1)} ) {
	vec3 flSun = vec3( 0.5, 0.6, 0.6 );
	#if NUM_DIR_LIGHTS > 0
		flSun = directionalLights[ 0 ].direction;
	#endif
	float flSide = clamp( flSun.x * 3.0, -1.0, 1.0 );
	float flPale = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	// a pale cloth is edge enough by itself; one that swallows light needs more of it
	float flEdge = mix( 1.0, 0.3, smoothstep( 0.08, 0.6, flPale ) ) * mix( 2.4, 1.0, smoothstep( 0.0, 0.09, flPale ) ) * ( 1.0 - 0.75 * smoothstep( 0.55, 0.95, saturate( dot( geometryNormal, geometryViewDir ) ) ) );
	IncidentLight flLamp;
	flLamp.visible = true;
	// seen against the sun, the fill has to do more, or a dark coat becomes a black shape
	flLamp.direction = normalize( vec3( -1.8 * flSide, 0.35, 3.0 ) );
	flLamp.color = uFlFill * ( 1.0 + 1.1 * max( 0.0, - flSun.z ) );
	float flHard = 0.4; // (a wide, soft lamp: no hard shine)
	#ifdef EB_SKIN
		// warm light on skin, and no grey film over a dark one
		flLamp.color *= vec3( 1.2, 0.97, 0.8 );
		flHard = 0.12;
		flEdge = min( flEdge, 0.6 );
	#endif
	vec3 flShine = reflectedLight.directSpecular;
	RE_Direct( flLamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	reflectedLight.directSpecular = mix( flShine, reflectedLight.directSpecular, flHard );
	flLamp.direction = normalize( vec3( -2.4 * flSide, 2.4, -3.2 ) );
	flLamp.color = uFlRim * flEdge * smoothstep( -0.25, 0.1, dot( nonPerturbedNormal, flLamp.direction ) ); // (what faces away stays dark, whatever its relief says)
	RE_Direct( flLamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	flLamp.direction = normalize( vec3( 3.0 * flSide, 1.4, -2.4 ) );
	flLamp.color = uFlKick * flEdge * smoothstep( -0.25, 0.1, dot( nonPerturbedNormal, flLamp.direction ) );
	RE_Direct( flLamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
`
