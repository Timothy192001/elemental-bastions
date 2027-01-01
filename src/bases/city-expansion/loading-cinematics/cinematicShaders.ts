// The four pictures. Each is one fragment shader over the whole screen: a shared kit (sky, city, ramparts, fighters,
// light) with the faction's own element in the middle. Only the faction on show is ever compiled.
import type { FactionId } from '../../core/index.ts'

export const VERTEX = `#version 300 es
out vec2 vNdc;
void main() {
  vNdc = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(vNdc, 0., 1.);
}`

const KIT = `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 oColor;
uniform vec4 uView;    // aspect, half height, middle y, half the distance between the fighters
uniform vec3 uClock;   // seconds, how far the picture has faded in, pixel size in scene units
uniform vec4 uFoeBlow; // head, power, ward, gather
uniform vec4 uBlow;    // head, power, hit, seconds since the hit
uniform vec2 uHero[16];
uniform vec2 uFoe[16];
uniform sampler2D uNoise;
#define T uClock.x
#define sat(x) clamp(x, 0., 1.)
float sq(float x) { return x * x; } // (pow() of something below zero is anybody's guess)

float n1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return texture(uNoise, (i + f + .5) / 128.).r; }
float fbm(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 4; i++) { s += a * n1(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; }
  return s;
}
float h1(float n) { return texture(uNoise, (vec2(mod(n, 128.), floor(n / 128.) * 7. + 3.) + .5) / 128.).g; }
vec4 h2(vec2 i) { return textureLod(uNoise, (i + .5) / 128., 0.); }
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float cover(float d) { return sat(.5 - d / uClock.z); }
/** nearest place on the curve a-b-c: distance, share along it, signed side */
vec3 arc(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec3 best = vec3(9., 0., 0.);
  vec2 q = a;
  for (int i = 1; i <= 12; i++) {
    float t = float(i) / 12.;
    vec2 r = mix(mix(a, b, t), mix(b, c, t), t), e = r - q, w = p - q;
    float k = sat(dot(w, e) / dot(e, e));
    float d = length(w - e * k);
    if (d < best.x) best = vec3(d, (float(i) - 1. + k) / 12., sign(e.x * w.y - e.y * w.x));
    q = r;
  }
  return best;
}
/** broken stone: distance to the nearest crack, and the piece's own number */
vec2 pieces(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = 9., b = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec4 h = h2(i + vec2(x, y));
    vec2 r = vec2(x, y) + h.xy * .8 + .1 - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; id = h.z; } else b = min(b, d);
  }
  return vec2(sqrt(b) - sqrt(a), id);
}

struct Light { vec2 at; vec3 color; float reach; };
Light gBlow, gGuard;

vec3 fall(Light l, vec2 p) { vec2 d = p - l.at; return l.color / (1. + dot(d, d) / (l.reach * l.reach)); }
`

/** What the faction decides: SUN, the sky's colours, the city's shape, the fighters' cloth. */
const PALETTES: Readonly<Record<FactionId, string>> = {
  flame: `
const vec2 SUN = vec2(.12, .34); const float SUN_SIZE = .0; const float STARS = .3;
const vec3 SKY_TOP = vec3(.012, .006, .012), SKY_MID = vec3(.12, .022, .016), SKY_LOW = vec3(.85, .2, .035), CLOUD = vec3(.5, .09, .025);
const vec3 RIM = vec3(1.5, .5, .14), AMBIENT = vec3(.075, .04, .045), HAZE = vec3(.34, .07, .02), BRICK = vec3(.15, .105, .1), WINDOW = vec3(2.6, .9, .2);
const float ROOF = 0.; const float GAP = .26;
const vec3 HERO_CLOTH = vec3(.36, .035, .025), HERO_CLOAK = vec3(.15, .018, .018), HERO_TRIM = vec3(.8, .42, .13);
const vec3 FOE_CLOTH = vec3(.04, .13, .32), FOE_CLOAK = vec3(.02, .055, .16), FOE_TRIM = vec3(.55, .68, .78);
const vec3 FOE_LIGHT = vec3(.25, .9, 1.9), OWN_LIGHT = vec3(2.6, .85, .16);`,
  tide: `
const vec2 SUN = vec2(-.36, .92); const float SUN_SIZE = .13; const float STARS = 1.;
const vec3 SKY_TOP = vec3(.006, .014, .045), SKY_MID = vec3(.016, .065, .16), SKY_LOW = vec3(.17, .42, .6), CLOUD = vec3(.08, .2, .34);
const vec3 RIM = vec3(.55, .95, 1.4), AMBIENT = vec3(.03, .055, .1), HAZE = vec3(.07, .2, .33), BRICK = vec3(.13, .19, .26), WINDOW = vec3(2.2, 1.3, .5);
const float ROOF = 1.; const float GAP = .3;
const vec3 HERO_CLOTH = vec3(.045, .16, .38), HERO_CLOAK = vec3(.02, .06, .18), HERO_TRIM = vec3(.62, .76, .86);
const vec3 FOE_CLOTH = vec3(.34, .035, .025), FOE_CLOAK = vec3(.13, .018, .018), FOE_TRIM = vec3(.8, .42, .13);
const vec3 FOE_LIGHT = vec3(2.4, .8, .15), OWN_LIGHT = vec3(.22, .95, 1.8);`,
  stone: `
const vec2 SUN = vec2(.5, .4); const float SUN_SIZE = .1; const float STARS = 0.;
const vec3 SKY_TOP = vec3(.02, .04, .045), SKY_MID = vec3(.13, .15, .085), SKY_LOW = vec3(1., .5, .15), CLOUD = vec3(.6, .3, .1);
const vec3 RIM = vec3(1.4, .82, .35), AMBIENT = vec3(.055, .065, .05), HAZE = vec3(.36, .24, .1), BRICK = vec3(.2, .19, .145), WINDOW = vec3(2.2, 1.2, .35);
const float ROOF = 2.; const float GAP = .22;
const vec3 HERO_CLOTH = vec3(.075, .17, .055), HERO_CLOAK = vec3(.045, .075, .03), HERO_TRIM = vec3(.66, .5, .2);
const vec3 FOE_CLOTH = vec3(.36, .37, .4), FOE_CLOAK = vec3(.16, .19, .24), FOE_TRIM = vec3(.8, .76, .6);
const vec3 FOE_LIGHT = vec3(.9, 1.1, 1.25), OWN_LIGHT = vec3(.5, 1.5, .28);`,
  gale: `
const vec2 SUN = vec2(-.2, .5); const float SUN_SIZE = .11; const float STARS = 0.;
const vec3 SKY_TOP = vec3(.05, .12, .28), SKY_MID = vec3(.2, .34, .5), SKY_LOW = vec3(1.05, .72, .45), CLOUD = vec3(.95, .74, .6);
const vec3 RIM = vec3(1.5, 1.1, .75), AMBIENT = vec3(.13, .16, .21), HAZE = vec3(.3, .37, .48), BRICK = vec3(.3, .29, .29), WINDOW = vec3(1.3, .9, .5);
const float ROOF = 3.; const float GAP = .34;
const vec3 HERO_CLOTH = vec3(.52, .46, .36), HERO_CLOAK = vec3(.55, .26, .08), HERO_TRIM = vec3(.85, .72, .42);
const vec3 FOE_CLOTH = vec3(.085, .16, .06), FOE_CLOAK = vec3(.05, .075, .035), FOE_TRIM = vec3(.6, .45, .18);
const vec3 FOE_LIGHT = vec3(.5, 1.2, .25), OWN_LIGHT = vec3(1.15, 1.35, 1.5);`,
}

const WORLD = `
vec3 sky(vec2 p) {
  float y = p.y;
  vec3 c = mix(SKY_LOW, SKY_MID, smoothstep(.05, .75, y));
  c = mix(c, SKY_TOP, smoothstep(.6, 1.7, y));
  vec2 d = p - SUN;
  float r = length(d);
  vec4 st = h2(floor(p * 46.));
  c += STARS * step(.965, st.x) * smoothstep(.16, .0, length(fract(p * 46.) - .3 - .4 * st.yz)) * (.5 + .5 * sin(T * 2. + st.w * 40.)) * smoothstep(.4, 1.1, y);
  c += RIM * (.34 * exp(-r * 3.2) + .3 * exp(-r * 9.));
  if (SUN_SIZE > 0.) c = mix(c, RIM * 1.35 + .35 - .22 * fbm(p * 11.), smoothstep(uClock.z * 1.5, -uClock.z * 1.5, r - SUN_SIZE));
  // clouds in two sheets, their edges lit from the low light
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    vec2 q = p * vec2(1.1 + k * .7, 2.8 + k * 1.6) + vec2(T * (.016 + k * .02), k * 9.);
    float n = fbm(q + .6 * fbm(q * 1.7 + T * .02));
    float lit = n - fbm(q + (SUN - p) * .22 + .6 * n1(q * 1.7));
    c = mix(c, CLOUD * (.35 + .5 * smoothstep(1.4, .1, y)) + RIM * .55 * max(0., lit * 3. + .1) * exp(-r * 1.1), smoothstep(.45, .8, n) * (.75 - .25 * k) * smoothstep(-.05, .3, y));
  }
  return c;
}

/** a row of towers: cover, the light in their windows, and the side that faces the low light */
vec3 towers(vec2 p, float w, float tall, float seed) {
  float i = floor(p.x / w);
  vec4 h = h2(vec2(i + 60., seed));
  float x = p.x - (i + .5) * w - (h.x - .5) * w * .2;
  float keep = exp(-sq((i + .5) * w * 1.5));
  float half_ = w * (.23 + .15 * h.y);
  float top = tall * (.3 + .4 * h.z + .85 * keep);
  float wall = top * (.34 + .1 * n1(vec2(p.x * 3., seed)));
  float d = max(abs(x) - half_, p.y - top);
  d = min(d, p.y - wall + .018 * step(.5, fract(p.x * 22.)));
  float up = p.y - top;
  if (ROOF < .5) d = min(d, max(abs(x) - half_ * 1.25 * max(0., 1. - pow(max(0., up) / (half_ * 3.4), .6)), max(-up, up - half_ * 3.2))); // hooked spires
  else if (ROOF < 1.5) d = min(d, max(abs(x) - (half_ * 1.3 - up * .36), -up) * .9);                                 // steep cones
  else if (ROOF < 2.5) d = min(d, max(abs(x) - half_ * 1.28, abs(up - .02) - .03 - .02 * step(.5, fract(x / half_ * 2. + .25)))); // battlements
  else {                                                                                                                         // wide eaves, tier on tier
    float tier = half_ * 1.1;
    float k = clamp(floor((up + tier) / tier), 0., 2.);
    float v = up + tier - k * tier;
    d = min(d, max(abs(x) - (half_ * (1.75 - .45 * k) - v * .95 + v * v * 1.2 / half_ * .4), abs(v - tier * .5) - tier * .5));
  }
  vec2 g = vec2(x / half_ * 2.5, p.y * 15.);
  vec4 l = h2(floor(g) + vec2(i * 5. + 9., seed + 20.));
  float lit = step(.62, l.x) * step(abs(x), half_ * .8) * step(p.y, top - .02) * step(abs(fract(g.x) - .5), .16) * step(abs(fract(g.y) - .5), .27);
  float side = smoothstep(-.1, 1., x / half_ * sign(SUN.x - p.x)) * (.55 + .7 * n1(p * vec2(40., 26.)));
  return vec3(cover(d), lit * (.75 + .25 * sin(T * 3. * l.y + l.z * 30.)), side);
}

vec3 city(vec3 c, vec2 p) {
  // hills, the far town and the citadel, each nearer one less lost in the haze
  float hill = .16 + .2 * fbm(vec2(p.x * 1.3 + 4., 2.)) + .1 * fbm(vec2(p.x * 5., 8.));
  c = mix(c, mix(c, HAZE, .75), cover(p.y - hill * 1.5));
  vec3 a = towers(p + vec2(.13, 0.), .15, .46, 11.);
  c = mix(c, HAZE * (.62 + .5 * sat(1. - p.y * 1.6)) + a.y * WINDOW * .12 + RIM * .05 * a.z, a.x);
  vec3 b = towers(p, .33, .88, 31.);
  float mist = fbm(p * vec2(1.5, 4.) + vec2(T * .05, 0.));
  vec3 near = HAZE * (.2 + .34 * exp(-max(0., p.y) * 3.4) * (.6 + mist)) + b.y * WINDOW * .55 + RIM * .13 * b.z * exp(-length(p - SUN) * .8);
  c = mix(c, near, b.x);
  c += HAZE * .55 * mist * smoothstep(.55, -.1, p.y);
  return c;
}

/** where the breach's edge is, at this height */
float edge(float y) { return GAP + .035 * (n1(vec2(y * 26., 3.)) - .5) + .1 * sat(-y) ; }

vec3 stonework(vec2 p, vec3 base, vec2 size) {
  vec2 q = p / size;
  float row = floor(q.y);
  q.x += .5 * mod(row, 2.) + .3 * h1(row + 40.);
  vec4 h = h2(vec2(floor(q.x) + 30., row + 50.));
  vec2 f = fract(q) - .5;
  float d = box(f * size, size * .5 - .006) + .006 * (n1(p * 60.) - .5);
  float grain = fbm(p * 24. + h.xy * 9.);
  vec3 c = base * (.55 + .6 * h.x) * (.6 + .75 * grain);
  // each block's upper edge catches the light, its foot is dark
  c *= 1. + .8 * smoothstep(-.014, 0., d) * smoothstep(-.1, .4, f.y) - .45 * smoothstep(-.02, 0., d) * smoothstep(.1, -.4, f.y);
  return c * mix(1., .22, smoothstep(-.002, .003, d));
}

vec3 rampart(vec3 c, vec2 p) {
  float away = abs(p.x);
  float in_ = away - edge(p.y);
  // the parapet behind the fighters
  float m = fract(p.x * 3.1 + .2) - .5;
  float merlon = max(max(abs(m) / 3.1 - .105, p.y - .17), -in_ + .07 + .06 * n1(vec2(p.y * 40., 9.)));
  float low = max(p.y - .065, -in_ + .03);
  float d = min(merlon, low);
  if (d < .02 && p.y > -.05) {
    vec3 s = stonework(p + .37, BRICK * .8, vec2(.105, .055));
    vec3 l = AMBIENT * 2.4 + RIM * .3 * smoothstep(-.03, 0., d) + fall(gBlow, p) * .5 + fall(gGuard, p) * .5;
    c = mix(c, s * l * 1.5, cover(d));
  }
  // the wall itself
  float w = max(p.y, -in_);
  if (w < .02) {
    vec3 s = stonework(p, BRICK, vec2(.16, .078));
    float lip = smoothstep(-.028, -.02, p.y);
    vec3 l = AMBIENT * 2. * smoothstep(-1.5, .1, p.y) + RIM * (.12 * smoothstep(-.7, 0., p.y) + .6 * lip) + RIM * .45 * smoothstep(-.05, 0., w) * step(p.y, -.03)
      + (fall(gBlow, p) + fall(gGuard, p)) * (.3 + .5 * lip) * smoothstep(-1.3, 0., p.y);
    s *= mix(1., .35, smoothstep(-.045, -.03, p.y) * (1. - lip));
    c = mix(c, s * l * 1.5, cover(w));
  }
  return c;
}

/** paint one limb: a tapered capsule with a round body */
void limb(inout vec4 c, vec2 p, vec2 a, vec2 b, float ra, float rb, vec3 cloth, float folds) {
  vec2 e = b - a, w = p - a;
  float k = sat(dot(w, e) / max(1e-6, dot(e, e)));
  float r = mix(ra, rb, k);
  vec2 o = w - e * k;
  float d = length(o) - r;
  if (d > uClock.z) return;
  vec2 n = o / r;
  if (folds > 0.) {
    float s = (e.x * o.y - e.y * o.x) / max(1e-6, length(e)) / r;
    n += normalize(vec2(-e.y, e.x) + 1e-6) * folds * sin(s * 9. + k * 3. + 4. * n1(vec2(s * 3., k * 2. + a.x))) * (.3 + k);
  }
  float z = sqrt(max(0.03, 1. - dot(n, n)));
  vec2 toSun = normalize(SUN + vec2(0., .35) - p);
  vec2 l1 = gBlow.at - p, l2 = gGuard.at - p;
  vec3 light = AMBIENT * (1.5 + n.y) + .09 * z
    + RIM * pow(1. - z, 2.) * max(0., .35 + dot(n, toSun)) * 1.5
    + fall(gBlow, p) * max(0., .25 * z + dot(n, normalize(l1 + 1e-4)))
    + fall(gGuard, p) * max(0., .25 * z + dot(n, normalize(l2 + 1e-4)));
  c = mix(c, vec4(cloth * light * 2.6, 1.), cover(d));
}

/** a sheet of cloth hung along a-b-c: it widens, folds along its length and ends in a ragged hem */
void sheet(inout vec4 c, vec2 p, vec2 a, vec2 b, vec2 e, float w0, float w1, vec3 cloth) {
  vec3 v = arc(p, a, b, e);
  float w = mix(w0, w1, v.y) * (1. + .1 * sin(v.y * 7. - T * 5.));
  float s = v.x * v.z / w;
  float hem = 1. - v.y - .1 * n1(vec2(s * 5. + 9., a.y * 3.));
  float d = max(v.x - w, -hem * length(e - a) * 1.2);
  if (d > uClock.z) return;
  float fold = s * 8. + 2.5 * n1(vec2(s * 2.5, v.y * 2.5 - T * .7));
  vec2 across = normalize(vec2(-(e.y - a.y), e.x - a.x));
  vec2 n = across * (s * .55 + .6 * cos(fold) * (.35 + .65 * v.y));
  float z = sqrt(max(.05, 1. - dot(n, n)));
  vec3 light = AMBIENT * 1.6 + .07 * z + RIM * (.16 * max(0., dot(n, normalize(SUN + vec2(0., .35) - p))) + .5 * smoothstep(.75, 1., abs(s)) * max(0., dot(across * sign(s), normalize(SUN - p))))
    + (fall(gBlow, p) + fall(gGuard, p)) * max(0., .22 * z + .8 * dot(n, normalize(gBlow.at - p)));
  c = mix(c, vec4(cloth * light * (.65 + .5 * sin(fold)) * 2.6, 1.), cover(d));
}

vec3 fighter(vec3 under, vec2 p, vec2 j[16], vec3 cloth, vec3 cloak, vec3 trim, vec3 own) {
  vec2 mid = j[2];
  if (abs(p.x - mid.x) > .5 || p.y > mid.y + .56 || p.y < mid.y - .5) return under;
  float s = j[15].x;
  // standing on something: a soft dark patch
  vec2 g = (p - vec2(mid.x, .0)) / vec2(.19, .02);
  under *= 1. - .55 * exp(-dot(g, g)) * smoothstep(.3, 0., j[15].y);
  vec4 c = vec4(under, 0.);
  vec3 skin = vec3(.3, .17, .1), dark = cloth * .4 + .012;
  sheet(c, p, j[1] + vec2(-s * .008, .012), 2. * j[12] - (j[1] + j[13]) * .5, j[13], .03, .082, cloak * 1.35);
  limb(c, p, j[1] - vec2(0., .02), j[5], .028, .025, cloth * .7, .25);
  limb(c, p, j[5], j[6], .027, .017, cloth * .7, .25);
  limb(c, p, j[6], j[6] + normalize(j[6] - j[5]) * .012, .0135, .012, skin, 0.);
  limb(c, p, j[2], j[9], .038, .03, dark, .2);
  limb(c, p, j[9], j[10] + vec2(0., .025), .029, .019, dark, .2);
  limb(c, p, j[10] + vec2(0., .013), j[10] + vec2(s * .04, .01), .017, .011, trim * .3, 0.);
  limb(c, p, j[2], j[7], .04, .031, dark, .2);
  limb(c, p, j[7], j[8] + vec2(0., .025), .03, .02, dark, .2);
  limb(c, p, j[8] + vec2(0., .013), j[8] + vec2(s * .042, .01), .018, .011, trim * .3, 0.);
  // the robe: skirt, chest, sash, collar
  sheet(c, p, j[2] + vec2(0., .025), mix(j[2], j[14], .5), j[14] - vec2(0., .035), .04, .078, cloth * 1.1);
  limb(c, p, j[2], j[1] - vec2(0., .035), .042, .053, cloth, .3);
  limb(c, p, j[2] + vec2(-.03, .02), j[2] + vec2(.03, .02), .013, .013, trim, 0.);
  limb(c, p, j[1] + vec2(-.03 * s, -.03), j[1] + vec2(.022 * s, -.006), .024, .02, cloak * 1.3, .2);
  // the hood, and a face in its shadow with the element in the eyes
  vec2 o = j[0];
  limb(c, p, o + vec2(s * .001, .002), o + vec2(-s * .038, -.006), .04, .02, cloak * 1.5, .1);
  limb(c, p, o + vec2(-s * .014, -.03), o + vec2(s * .002, .004), .034, .04, cloak * 1.5, .15);
  vec2 f = p - o - vec2(s * .017, -.005);
  float face = max(length(f * vec2(1.15, 1.) - vec2(s * .006, 0.)) - .027, -.012 - s * f.x);
  c = mix(c, vec4(vec3(.012) + skin * .16 * sat(-f.y * 30.), 1.), cover(face));
  c.rgb += own * .7 * exp(-sq(length((f - vec2(s * .007, .004)) * vec2(1., 2.2)) * 130.));
  limb(c, p, j[1] - vec2(0., .025), j[3], .031, .027, cloth * 1.15, .3);
  limb(c, p, j[3], j[4], .03, .019, cloth * 1.15, .3);
  limb(c, p, mix(j[3], j[4], .72), mix(j[3], j[4], .82), .02, .02, trim, 0.);
  limb(c, p, j[4], j[4] + normalize(j[4] - j[3]) * .014, .015, .013, skin, 0.);
  return c.rgb;
}

vec2 between(vec2 a, vec2 b) { return (a + b) * .5; }

/** a thrown ball of the foe's element with its tail; what is lit, and what covers */
vec4 thrown(vec2 p) {
  float w = uFoeBlow.y;
  if (w <= .01) return vec4(0.);
  vec2 a = between(uFoe[4], uFoe[6]), b = uHero[4] + vec2(.09, 0.);
  vec2 top = (a + b) * .5 + vec2(0., .26);
  float k = uFoeBlow.x;
  vec2 at = mix(mix(a, top, k), mix(top, b, k), k);
  vec3 v = arc(p, a, top, b);
  float n = fbm(p * 13. + vec2(T * 5., -T * 2.));
  float tail = step(v.y, k) * exp(-(k - v.y) * 6.) * smoothstep(.055, .0, v.x + .035 * n);
  float r = length(p - at);
  float ball = smoothstep(.075, .02, r + .05 * (n - .4));
  float s = (ball * 1.4 + tail * .8 + .09 / (1. + r * r * 260.)) * w;
  return vec4(FOE_LIGHT * s * (.8 + n) + ball * ball * .7 * w, sat(ball * .4) * w);
}

/** bits on the wind: kind 0 embers, 1 snow, 2 dust, 3 leaves and streaks */
vec3 motes(vec2 p, float kind) {
  vec3 c = vec3(0.);
  for (int i = 0; i < 3; i++) {
    float k = float(i), z = 3.4 + k * 2.4;
    vec2 go = kind < .5 ? vec2(.12, -.32) : kind < 1.5 ? vec2(.1, .2) : kind < 2.5 ? vec2(-.12, -.04) : vec2(-1.1, -.1);
    vec2 q = p * z + go * T * (1.6 + k * .5) + vec2(k * 17., .25 * sin(T * .7 + p.x * 2. + k));
    vec4 h = h2(floor(q) + k * 31.);
    vec2 f = fract(q) - .5 - (h.xy - .5) * .6;
    float on = step(.45, h.z) * (kind < .5 ? .55 + .45 * sin(T * (1. + 3. * h.w) + h.z * 50.) : 1.);
    if (kind > 2.5) f = vec2(f.x * .14, f.y + .06 * sin(f.x * 4. + T * 3.));
    c += on * smoothstep(.05 + .03 * h.w, .0, length(f)) * (1.1 - .28 * k);
  }
  return c;
}

/** where the blow lands: the flash, its ring, and sparks flung out */
vec3 landing(vec2 p, vec2 at, vec3 tint) {
  float age = uBlow.w, hit = uBlow.z;
  if (hit <= .004) return vec3(0.);
  vec2 d = p - at;
  float r = length(d), a = atan(d.y, d.x);
  vec3 c = tint * hit * (.5 / (1. + r * r * 26.)) + hit * hit * .5 / (1. + r * r * 170.);
  float ring = age * 1.5;
  c += tint * .7 * smoothstep(.05 + age * .1, 0., abs(r - ring + .05 * n1(vec2(a * 4., T)))) * exp(-age * 3.6);
  for (int i = 0; i < 2; i++) {
    float slot = a * (5.5 + 3. * float(i)) + float(i) * 11.;
    vec4 h = h2(vec2(floor(slot) + 40., 77. + float(i) * 5.));
    float reach = (1. - exp(-age * 3.2)) * (.35 + .75 * h.x);
    float line = smoothstep(.4, .05, abs(fract(slot) - .5) * (1. + r * 10.)) * smoothstep(.1 * exp(-age), 0., abs(r + age * age * .12 * d.y / max(r, .01) - reach));
    c += (tint * .9 + .25) * line * exp(-age * 2.2) * step(.5, h.y);
  }
  return c;
}
`

/** `back`: behind the fighters, `front`: before them. Both lay the element over what is there. */
const ELEMENTS: Readonly<Record<FactionId, string>> = {
  flame: `
const float MOTE = 0.;
/** white-hot to red to smoke, by heat */
vec4 burn(float h) { h = sat(h); return vec4(vec3(3.4, 1.05, .16) * h * h * 1.25 + vec3(.5, .55, .5) * pow(h, 6.) + vec3(.45, .05, .01) * h, sat(h * 1.5)); }
void lay(inout vec3 c, vec4 f) { c = c * (1. - f.a * .85) + f.rgb; }
vec3 back(vec3 c, vec2 p) {
  // the lava below the breach lights the gap
  float y = p.y + .95 + .03 * n1(vec2(p.x * 6. + T * .3, T * .4));
  c += vec3(1.3, .3, .04) * .34 * exp(-max(0., y) * 2.6) * smoothstep(.62, .1, abs(p.x));
  // far fires in the town
  for (int i = 0; i < 3; i++) {
    vec2 q = p - vec2(-.62 + float(i) * .6, .1);
    float n = fbm(q * vec2(9., 5.) - vec2(0., T * 1.3 + float(i) * 7.));
    float h = smoothstep(.12, 0., abs(q.x) + .1 * (n - .4)) * smoothstep(.34, 0., q.y + .2 * n) * smoothstep(-.1, .02, q.y);
    lay(c, burn(h * .7) * .55);
  }
  // the ward: a curtain of flame out of the walkway
  float w = uFoeBlow.z;
  if (w > .01) {
    vec2 q = p - vec2(uHero[4].x + .09, 0.);
    float n = fbm(vec2(q.x * 9., q.y * 5. - T * 3.4));
    lay(c, burn(w * smoothstep(.11, .0, abs(q.x + .05 * sin(q.y * 7. - T * 4.)) + .09 * (n - .35)) * smoothstep(.72 * w, .1, q.y + .3 * n) * step(0., q.y)));
  }
  return c;
}
vec2 landed() { return vec2(uFoe[2].x - .06, .26); }
vec3 front(vec3 c, vec2 p) {
  vec2 hand = between(uHero[4], uHero[6]);
  // drawn in: a wheel of fire closing round the hands
  float g = uFoeBlow.w;
  if (g > .01) {
    vec2 q = p - hand;
    float r = length(q), a = atan(q.y, q.x);
    float n = fbm(vec2(a * 1.6 + r * 9. - T * 5., r * 9. + T * 2.));
    lay(c, burn(g * (smoothstep(.09, 0., abs(r - .17 + .06 * g) + .1 * (n - .35)) * .9 + smoothstep(.09, .0, r + .05 * n))));
  }
  float w = uBlow.y;
  if (w > .01) {
    // the arc: up behind the hero, over the breach and down upon the foe
    vec2 a = vec2(uHero[2].x - .24, .2), b = vec2(-.02, 1.36), e = landed();
    vec3 v = arc(p, a, b, e);
    float head = mix(.35, 1.02, uBlow.x);
    float along = v.y / head;
    float gone = sat(uBlow.w > 90. ? 0. : uBlow.w * .75);
    float n = fbm(vec2(v.y * 8. - T * 2.6, v.x * v.z * 11. + T * .8));
    float m = fbm(p * 11. - vec2(T * 1.1, T * 2.8));
    float wide = (.035 + .15 * sin(min(1., along) * 2.7) * along) * (1. - .5 * gone);
    float h = smoothstep(wide * 1.5, 0., v.x + wide * 1.5 * (n - .4) + .07 * (m - .4)) * smoothstep(1.02, .95, along) * smoothstep(gone - .05, gone + .3, v.y + .12 * m);
    // tongues licking off its outer edge
    h = max(h, .75 * smoothstep(.1, 0., abs(v.x - wide - .05 * m)) * smoothstep(.42, .7, m) * step(along, 1.) * step(gone, v.y));
    lay(c, burn(h * w * 1.15));
    c += vec3(1.2, .34, .05) * .22 * exp(-v.x * 6.) * w * step(v.y, head) * (1. - gone);
    // where it lands the walkway burns
    vec2 q = p - vec2(e.x, 0.);
    float t = fbm(vec2(q.x * 7., q.y * 4.5 - T * 2.4));
    float on = step(uBlow.w, 90.) * exp(-min(9., uBlow.w) * .7);
    lay(c, burn(on * smoothstep(.36, .05, abs(q.x) + .2 * (t - .4)) * smoothstep(.6, 0., q.y + .5 * t) * step(-.01, q.y)));
  }
  return c;
}`,
  tide: `
const float MOTE = 1.;
/** water with a slope: deep body, bright edge, the moon on it */
vec3 water(vec2 n, float thick) {
  vec3 c = mix(vec3(.05, .34, .5), vec3(.006, .06, .15), sat(thick));
  float f = pow(sat(length(n)), 2.);
  c += vec3(.3, .7, .95) * f * .55 + vec3(1.2, 1.5, 1.7) * pow(sat(dot(normalize(vec3(n, .7)), normalize(vec3(-.35, .75, .6)))), 26.);
  return c + (gBlow.color + gGuard.color) * .02;
}
vec2 slope(vec2 p) { float e = .035; float a = fbm(p); return vec2(fbm(p + vec2(e, 0.)) - a, fbm(p + vec2(0., e)) - a) / e; }
float shard(vec2 p, vec2 at, float lean, float tall, float w) {
  p -= at; p.x -= p.y * lean;
  return max(abs(p.x) - w * (1. - p.y / tall), -p.y);
}
vec3 ice(vec2 p, float d, float id) {
  float f = pieces(p * 9. + id * 7.).x;
  return vec3(.09, .3, .46) + vec3(.4, .75, .95) * (smoothstep(.02, 0., abs(d)) + .6 * smoothstep(.08, 0., f)) + vec3(.2, .4, .5) * n1(p * 30. + id * 9.) + gBlow.color * .04;
}
vec2 landed() { return vec2(uFoe[2].x - .04, .24); }
vec3 back(vec3 c, vec2 p) {
  // the harbour stands in the breach
  float y = -.42 + .02 * sin(p.x * 14. + T * 1.4) + .02 * n1(vec2(p.x * 9. - T, T * .6));
  if (p.y < y) c = water(slope(p * vec2(5., 11.) + vec2(T * .4, T * .2)) * .35, .35 + (y - p.y) * 1.5) * .7;
  c += vec3(.4, .7, .9) * .5 * smoothstep(.012, 0., abs(p.y - y));
  float w = uFoeBlow.z;
  if (w > .01) for (int i = 0; i < 4; i++) {
    // the ward: ice out of the walkway
    float k = float(i);
    vec4 h = h2(vec2(k + 70., 14.));
    float d = shard(p, vec2(uHero[4].x + .03 + k * .055, 0.), .12 + .3 * (h.x - .3), (.4 + .3 * h.y) * w, .045 + .02 * h.z);
    c = mix(c, ice(p, d, k), cover(d) * .88);
  }
  return c;
}
vec3 front(vec3 c, vec2 p) {
  float g = uFoeBlow.w;
  vec2 hand = between(uHero[4], uHero[6]);
  if (g > .01) {
    // strands climbing out of the breach to the hands
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      vec3 v = arc(p, vec2(-GAP + .06 + k * .05, -.6), vec2(-.05 - .2 * k, .5 + .1 * k), hand + vec2(0., .04 * k));
      float r = (.016 + .014 * sin(v.y * 9. - T * 7. + k * 2.)) * g + .008;
      float d = v.x - r;
      vec2 n = vec2(v.x * v.z / max(r, .001)) * .8;
      c = mix(c, water(n, .2), cover(d) * .85 * step(v.y, g * 1.3));
    }
    float r = length(p - hand) - .07 * g - .012 * sin(atan(p.y - hand.y, p.x - hand.x) * 3. + T * 6.);
    c = mix(c, water((p - hand) / .08, .1), cover(r) * .85 * step(.02, g));
  }
  float w = uBlow.y;
  if (w > .01) {
    // the wave: it rises behind the hero, runs along the wall and breaks over the foe
    float age = uBlow.w > 90. ? 0. : uBlow.w;
    float k = uBlow.x;
    float x0 = mix(-uView.w - .5, landed().x - .16, k * k * (3. - 2. * k));
    float tall = .92 * sat(k * 3.2) * w * exp(-age * 1.7);
    float X = p.x - x0;
    float wob = .05 * (fbm(vec2(p.x * 5. - T * 1.2, p.y * 4.)) - .45);
    float backY = tall * exp(-sq(min(0., X) / .62)) + wob;
    float body = max(p.y - backY, X - .16 - .22 * exp(-max(0., p.y) * 16.) + wob * 2.);
    // the hollow under the lip, and the lip thrown forward
    vec2 q = p - vec2(x0 + .23, tall * .46);
    float R = tall * .43;
    float hollow = length(q * vec2(1., .95)) - R;
    body = max(body, -hollow);
    vec3 lip = arc(p, vec2(x0 - .12, tall * .93), vec2(x0 + .3, tall * 1.12), vec2(x0 + .23 + R * .98, tall * .62));
    float ld = lip.x - .06 * (1. - lip.y) - .012 + wob * .5;
    float d = max(min(body, ld), -p.y - .02);
    if (d < .05 && tall > .02) {
      vec2 n = slope(vec2(X * 4. + p.y * 2., (p.y / tall) * 7. - X * 5. + T * 2.4)) * .4;
      float inner = sat(-d * 5.);
      float streak = fbm(vec2((length(q) - R) * 26., atan(q.y, q.x) * 3. + T * 3.));
      vec3 col = water(n + (1. - inner) * .35, inner) + vec3(.35, .62, .72) * smoothstep(.5, .8, streak) * .7;
      col = mix(col, vec3(.72, .88, .96), smoothstep(-.03, 0., d + .03 * streak) * .8);
      c = mix(c, col, cover(d) * .97);
    }
    // foam off the crest and at the foot
    float foam = fbm(p * 15. + vec2(-T * 3., T));
    float spray = smoothstep(.17, 0., lip.x + .16 * (foam - .3)) * smoothstep(.2, .9, lip.y) + .8 * smoothstep(.14, 0., abs(X - .15) + p.y * .9) * step(0., p.y);
    c = mix(c, vec3(.78, .92, 1.), sat(spray * smoothstep(.34, .62, foam) * 1.2 * sat(tall * 3.)));
    // it has broken: white water, and what is left of it freezes where it stands
    vec2 l = landed();
    float burst = exp(-age * 1.6) * step(.001, uBlow.z) * smoothstep(.62, 0., length((p - l) * vec2(.8, 1.)) + .55 * (foam - .35) - age * .22);
    c = mix(c, vec3(.72, .88, .98), sat(burst * 1.2));
    if (uBlow.w < 90.) for (int i = 0; i < 7; i++) {
      float m = float(i);
      vec4 h = h2(vec2(m + 90., 41.));
      float up = sat(age * 3.4 - m * .13) * w;
      float s = shard(p, vec2(GAP + .05 + m * .105 * uView.w / .7, 0.), .35 * (h.x - .6), (.2 + .36 * h.y) * up + .001, .034 + .025 * h.z);
      c = mix(c, ice(p, s, m + 3.), cover(s) * .9 * step(.02, up));
    }
  }
  return c;
}`,
  stone: `
const float MOTE = 2.;
vec3 rock(vec2 p, vec2 q, float glow) {
  vec2 v = pieces(q * 6.5 + .5 * n1(q * 14.));
  float g = fbm(q * 23.);
  vec3 c = vec3(.2, .185, .14) * (.35 + .75 * v.y) * (.55 + .9 * g);
  c *= AMBIENT * 7. + RIM * .75 * sat(.4 + (n1(q * 8. + .3) - n1(q * 8.)) * 5.) + (fall(gBlow, p) + fall(gGuard, p)) * .7;
  float crack = smoothstep(.055, .0, v.x);
  c *= 1. - .75 * crack;
  // the element shows in some of the cracks, and not down in the breach
  float vein = smoothstep(.42, .62, n1(q * 5. + 3.7)) * smoothstep(-.35, .05, p.y);
  return c + vec3(.4, 1.6, .18) * glow * vein * (crack * .9 + .16 * smoothstep(.3, 0., v.x));
}
/** a slab leaning out of the ground: distance, and its own coordinates */
vec3 slab(vec2 p, float x, float tall, float w, float lean) {
  vec2 q = p - vec2(x, 0.);
  q = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * q;
  float top = tall - .35 * abs(q.x) - .16 * q.x;
  float d = max(abs(q.x) - w * (1.08 - .28 * q.y / max(.05, tall)) - .02 * (n1(vec2(q.y * 17., x * 9.)) - .5), q.y - top - .02 * n1(q * 30.));
  return vec3(d, q);
}
vec2 landed() { return vec2(uFoe[2].x - .05, .24); }
vec3 back(vec3 c, vec2 p) {
  float w = uFoeBlow.z;
  if (w > .01) {
    vec3 s = slab(p, uHero[4].x + .1, .62 * w, .085, .12);
    c = mix(c, rock(p, s.yz, w * .8), cover(max(s.x, -p.y)));
  }
  // blocks hanging in the air while he draws on the wall
  float g = uFoeBlow.w;
  if (g > .01) for (int i = 0; i < 6; i++) {
    vec4 h = h2(vec2(float(i) + 20., 63.));
    vec2 at = vec2(uHero[2].x + (h.x - .5) * .95, -.1 + g * (.25 + .75 * h.y) + .02 * sin(T * 2. + h.z * 9.));
    vec2 q = p - at; float a = T * (h.w - .5) * 1.6 + h.z * 6.;
    q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
    float d = box(q, vec2(.022 + .035 * h.z, .02 + .026 * h.w)) - .008 * n1(q * 60. + h.xy * 20.);
    c = mix(c, rock(p, q + h.xy * 5., g * .7), cover(d) * step(-.02, p.y));
  }
  return c;
}
vec3 front(vec3 c, vec2 p) {
  // light running under his feet
  float g = uFoeBlow.w;
  c += vec3(.4, 1.5, .2) * g * .5 * smoothstep(.02, 0., abs(p.y + .01 + .02 * (n1(vec2(p.x * 20., 1.)) - .5))) * exp(-sq((p.x - uHero[2].x) * 3.));
  float w = uBlow.y;
  if (w <= .01) return c;
  // the monoliths come up one after the other, out of the wall and out of the breach
  float from = uHero[8].x + .07, to = uFoe[2].x + .02;
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + .5) / 8.;
    vec4 h = h2(vec2(float(i) + 11., 87.));
    float up = sat((uBlow.x - k * .86) * 6.5);
    up = up * (1.6 - .6 * up) * w;
    if (up <= .01) continue;
    float x = mix(from, to, k);
    float tall = (.17 + .5 * k * k + .16 * h.x) * up;
    vec3 s = slab(p, x, tall, .045 + .03 * h.y, .18 + .3 * h.z);
    float deep = abs(x) < GAP ? -.9 : 0.;
    float d = max(s.x, deep - p.y);
    c = mix(c, rock(p, s.yz + h.xy * 6., up * (1.1 - k * .3) * exp(-min(6., uBlow.w > 90. ? 0. : uBlow.w) * .5)), cover(d));
    // earth thrown up at its foot
    float dust = fbm((p - vec2(x, 0.)) * 7. - vec2(0., T * .5) + h.xy * 20.);
    float n = length((p - vec2(x, .02)) * vec2(1., 1.5));
    c = mix(c, HAZE * 1.05 + fall(gBlow, p) * .06, sat(smoothstep(.24, .02, n + .22 * (dust - .4)) * .62 * sin(sat((uBlow.x - k * .86) * 1.6 + step(uBlow.w, 90.) * uBlow.w * .4) * 3.14)));
  }
  // and the last breaks: pieces fly and fall
  if (uBlow.w < 90.) for (int i = 0; i < 12; i++) {
    float t = uBlow.w;
    vec4 h = h2(vec2(float(i) + 33., 25.));
    vec2 at = landed() + vec2((h.x - .55) * 1.1, .55 + 1.05 * h.y) * t - vec2(0., 1.5) * t * t;
    if (at.y < -.02 && abs(at.x) > GAP) at.y = -.02;
    vec2 q = p - at; float a = (h.w - .5) * 11. * min(t, 1.2);
    q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
    float d = box(q, vec2(.012 + .028 * h.z, .012 + .02 * h.w)) - .006;
    c = mix(c, rock(p, q + h.yz * 5., .5 * exp(-t)), cover(d) * (1. - smoothstep(1.4, 2.1, t)));
  }
  return c;
}`,
  gale: `
const float MOTE = 3.;
vec2 landed() { return vec2(uFoe[2].x - .05, .27); }
/** a strand of moving air */
float strand(float d, float w) { return smoothstep(w, 0., abs(d)); }
vec3 back(vec3 c, vec2 p) {
  // a sea of cloud under the breach
  float n = fbm(p * vec2(2.6, 5.) + vec2(T * .12, 0.));
  float y = -.36 + .24 * (n - .4);
  c = mix(c, mix(vec3(.36, .42, .54), vec3(1.05, .9, .76), sat(n * 1.5 - .2)), smoothstep(.05, -.08, p.y - y));
  float w = uFoeBlow.z;
  if (w > .01) {
    // the ward: a wheel of wind held out in front, seen nearly edge-on
    vec2 q = (p - uHero[4] - vec2(.09, -.02)) * vec2(2.1, 1.);
    float r = length(q), a = atan(q.y, q.x);
    float s = n1(vec2(a * 1.27 * 2. + r * 16. - T * 9., r * 7.));
    float disc = smoothstep(.29, .25, r) * smoothstep(.02, .2, r);
    c += vec3(.85, .97, 1.05) * w * (disc * smoothstep(.45, .85, s) * .8 + strand(r - .27, .016) * .8);
  }
  return c;
}
vec3 front(vec3 c, vec2 p) {
  vec2 hand = between(uHero[4], uHero[6]);
  float g = uFoeBlow.w;
  if (g > .01) for (int i = 0; i < 5; i++) {
    // drawn in: rings of air climbing round him
    float k = fract(float(i) / 5. + T * .55);
    vec2 q = p - vec2(uHero[2].x, -.02 + k * .72);
    float R = .12 + .15 * k + .1 * (1. - g);
    float a = atan(q.y * 4., q.x);
    float d = length(q * vec2(1., 4.)) - R;
    c += vec3(.85, .96, 1.05) * g * strand(d, .03) * (.3 + .7 * n1(vec2(a * 2. + T * 8., float(i) * 3.))) * sin(k * 3.14) * .85;
  }
  float w = uBlow.y;
  if (w <= .01) return c;
  // the spiral: strands wound round the line from his hands through the foe and on
  vec2 a = hand, b = landed() + vec2(.62, .1), e = b - a;
  float len = length(e);
  vec2 u = e / len, q = p - a;
  float x = dot(q, u) / len, y = dot(q, vec2(-u.y, u.x));
  float head = uBlow.x * .8 + (uBlow.w < 90. ? .3 * sat(uBlow.w * 3.) : 0.);
  float R = .06 + .27 * smoothstep(0., .7, x);
  float in_ = smoothstep(-.02, .06, x) * smoothstep(head, head - .12, x) * w;
  if (in_ > 0. && abs(y) < R * 1.5) {
    float body = smoothstep(R * 1.15, R * .4, abs(y));
    c = mix(c, vec3(.74, .84, .94) * (.5 + .7 * fbm(vec2(x * 9. - T * 6., y * 12. + x * 14.))), body * in_ * .5);
    for (int i = 0; i < 9; i++) {
      float k = float(i);
      vec4 h = h2(vec2(k + 5., 99.));
      float turn = x * (15. - 5. * x) - T * (9. + 2. * h.x) + k * .698;
      float r = R * (.62 + .5 * h.y);
      float d = y - r * sin(turn);
      float near = .5 + .5 * cos(turn);
      float slant = 1. + abs(cos(turn)) * r * 9.;
      c = mix(c, vec3(1.15, 1.22, 1.25), strand(d, (.005 + .015 * near) * slant * .6) * in_ * (.14 + .62 * near * near));
    }
  }
  // stones and leaves it carries with it
  for (int i = 0; i < 14; i++) {
    vec4 h = h2(vec2(float(i) + 51., 7.));
    float t = fract(h.x + T * (.55 + .4 * h.y));
    float turn = t * 13. - T * 8. + h.z * 6.3;
    vec2 at = a + u * t * len + vec2(-u.y, u.x) * (.05 + .3 * t) * (.6 + .5 * h.w) * sin(turn);
    vec2 r = p - at; float s = T * 7. * (h.y - .5) + h.z * 6.;
    r = mat2(cos(s), sin(s), -sin(s), cos(s)) * r;
    bool leaf = h.w > .45;
    float d = leaf ? length(r * vec2(.55, 1.5)) - .012 : box(r, vec2(.008 + .014 * h.z, .009 + .008 * h.y)) - .004;
    vec3 col = leaf ? mix(vec3(.95, .38, .08), vec3(.95, .68, .16), h.x) * .8 : vec3(.2, .18, .16) + RIM * .1;
    c = mix(c, col, cover(d) * w * smoothstep(head + .02, head - .06, t) * smoothstep(0., .1, t));
  }
  return c;
}`,
}

const MAIN = `
void main() {
  vec2 p = vec2(vNdc.x * uView.x, vNdc.y) * uView.y + vec2(0., uView.z);
  float t = T;
  vec2 land = landed(), hand = between(uHero[4], uHero[6]);
  float flick = .85 + .15 * n1(vec2(t * 9., 5.));
  // the blow lights the scene from wherever its head is; ward and foe's throw from in front of the hero
  vec2 crown = vec2(0., MOTE < .5 ? .95 : .35) * sin(uBlow.x * 3.14);
  gBlow = Light(mix(hand, land, uBlow.x) + crown, OWN_LIGHT * (uFoeBlow.w * .7 + uBlow.y * .9 * exp(-min(5., uBlow.w > 90. ? 0. : uBlow.w) * .5) + uBlow.z * 1.7) * flick, .3);
  gGuard = Light(mix(between(uFoe[4], uFoe[6]), uHero[4] + vec2(.1, .02), uFoeBlow.x), FOE_LIGHT * uFoeBlow.y * .8 + OWN_LIGHT * uFoeBlow.z * .5, .22);

  vec3 c = city(sky(p), p);
  c = rampart(c, p);
  c = back(c, p);
  c = fighter(c, p, uFoe, FOE_CLOTH, FOE_CLOAK, FOE_TRIM, FOE_LIGHT);
  c = fighter(c, p, uHero, HERO_CLOTH, HERO_CLOAK, HERO_TRIM, OWN_LIGHT);
  c = front(c, p);
  vec4 ball = thrown(p);
  c = c * (1. - ball.a) + ball.rgb;
  c += landing(p, land, OWN_LIGHT);
  // the foe's throw breaking on the ward
  float broke = uFoeBlow.x >= 1. ? uFoeBlow.y : 0.;
  vec2 d = p - uHero[4] - vec2(.1, 0.);
  c += (FOE_LIGHT * .8 + .2) * broke * .3 / (1. + dot(d, d) * 60.);
  vec3 m = motes(p, MOTE);
  c += MOTE < .5 ? m * vec3(2.6, .8, .15) * .7 : MOTE < 1.5 ? m * vec3(.5, .65, .8) * .5 : MOTE < 2.5 ? m * vec3(.75, .5, .22) * .3 : m * vec3(.9) * .22;

  // film: a soft shoulder, darker corners, a little grain
  c = max(vec3(0.), c);
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = pow(sat(c), vec3(1. / 2.2));
  c *= 1. - .3 * pow(length(vNdc * vec2(.72, .66)), 2.4);
  c += (h2(floor(gl_FragCoord.xy) + floor(t * 24.) * 7.).x - .5) * .022;
  oColor = vec4(c * uClock.y, 1.);
}`

export const fragmentFor = (faction: FactionId): string => KIT + PALETTES[faction] + WORLD + ELEMENTS[faction] + MAIN
