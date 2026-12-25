// Bind-space millimetres follow the skinned surface through every clip.
// The eye line and separation vary between exports.
export const landmarks = /* glsl */ `
uniform vec3 uAstraFace;
uniform vec4 uAstraEyes;
varying vec3 vAstraBind;
`

// The lowered Flame hood exposes the stair-stepped cut of the neck mesh.
// Ease its last rows onto the diagonal of the collar in the bind pose.
export const neck = /* glsl */ `
  {
    float side = abs(position.x)*1000.0;
    float down = uAstraFace.y-position.y*1000.0;
    float diagonal = down+1.52*side;
    float band = smoothstep(111.0,130.0,down) * (1.0-smoothstep(33.0,49.0,side))
      * smoothstep(-0.015,0.009,position.z) * (1.0-smoothstep(0.028,0.05,position.z));
    float fill = band*smoothstep(144.0,181.0,diagonal)*(204.0-diagonal)*0.93;
    transformed.y -= fill*0.001;
    vAstraBind.y -= fill*0.55;
  }
`

// Brow and smile use the same falloff on the hair cards and face mesh.
export const expression = /* glsl */ `
  vAstraBind = position * 1000.0;
  {
    vec3 p = vAstraBind;
    float x = abs(p.x);
    float y = p.y - uAstraFace.y;
    if (p.z > 45.0 && x < 66.0) {
      float focus = max(0.0, uAstraEyes.w);
      float smile = max(0.0, -uAstraEyes.w);
      vec2 brow = vec2((x - 25.0) / 23.0, (y - 16.0) / 8.0);
      float lift = (smile * (0.9 + sign(p.x) * 0.42) - focus * (3.5 - 0.057*x)) * exp(-dot(brow,brow));
      // Draw the upper skin margin and its lashes down together. The eye
      // cap fills the remaining gap without stretching the eyelid UVs.
      float lidX = (x-uAstraFace.x) / 15.0;
      float lidY = (y-5.5) / 4.2;
      lift -= (0.69 + 1.0*focus + 3.9*uAstraEyes.z) * max(0.0,1.0-lidX*lidX)
        * exp(-lidY*lidY);
      vec2 corner = vec2((x - 23.0) / 9.0, (y + uAstraFace.z) / 7.0);
      lift += 2.3 * smile * exp(-dot(corner,corner));
      transformed.y += 0.001 * lift * smoothstep(45.0, 67.0, p.z);
    }
  }
`

const falloff = /* glsl */ `
float astraSpot(vec2 p, vec2 at, vec2 radius) {
  vec2 d = (p-at)/radius;
  return exp(-dot(d,d));
}
`

export const skinFunctions = falloff + /* glsl */ `
vec4 astraSkin(vec3 p) {
  float x = abs(p.x);
  if (x > 600.0) {
    // T pose. The four long digits fan out along Z. Their bases
    // step back towards the little finger, as do the distal joints.
    float dorsal = smoothstep(1437.0,1463.0,p.y);
    float thumb = (1.0-dorsal) * smoothstep(-38.0,0.0,p.z);
    float row = clamp((-p.z-25.0)/25.5,0.0,3.0);
    float side = abs(fract(row+0.5)-0.5);
    float across = x - (824.0 - 2.1*row*row);
    float along = mix(across, (x-740.0)*0.82 + (1428.0-p.y)*0.56, thumb);
    float tip = smoothstep(59.0,89.0,along);
    float joint = 1.0-smoothstep(1.0,9.0,abs(mod(along+16.0,32.0)-16.0));
    float web = smoothstep(0.18,0.48,side) * smoothstep(-38.0,1.0,across) * (1.0-thumb);
    float tendon = (1.0 - smoothstep(0.02,0.3,side)) * dorsal * (1.0-thumb)
      * smoothstep(715.0,786.0,x) * (1.0-smoothstep(-9.0,8.0,across));
    float cuff = 1.0-smoothstep(692.0,751.0,x);
    float crease = 1.0-smoothstep(1.0,5.0,abs(across+27.0+row*4.5));
    float knuckle = joint * smoothstep(-12.0,0.0,along) * (1.0-tip);
    float ao = (0.76+0.065*dorsal) * (1.0-0.58*cuff) * (1.0-0.39*web)
      * (1.0-0.16*(1.0-dorsal)*crease - knuckle*(0.19-0.115*dorsal) + 0.105*tendon);
    float warm = tip + knuckle*0.69 + web*0.45;
    return vec4(ao * (vec3(0.93,0.97,1.0) + vec3(0.075,-0.085,-0.105)*warm),warm);
  }
  vec2 f = vec2(x,p.y-uAstraFace.y);
  float front = smoothstep(20.0,65.0,p.z);
  float socket = astraSpot(f,vec2(uAstraFace.x,3.0),vec2(21.0,12.0));
  float cheek = astraSpot(f,vec2(46.0,-26.0),vec2(19.0,17.0));
  float nose = astraSpot(f,vec2(0.0,-31.0),vec2(10.0,23.0));
  float fold = astraSpot(f,vec2(17.0-(f.y+49.0)*0.36,-55.0),vec2(4.8,14.0));
  float lip = astraSpot(f,vec2(0.0,-uAstraFace.z-11.0),vec2(16.0,5.0));
  float temple = astraSpot(f,vec2(66.0,13.0),vec2(13.0,30.0));
  float jaw = astraSpot(f,vec2(50.0,-83.0),vec2(21.0,27.0));
  float ear = smoothstep(66.0,80.0,x)*(1.0-smoothstep(13.0,48.0,abs(f.y+21.0)));
  float warm = front*(0.81*cheek+0.64*nose)+ear;
  float cool = (socket + 0.58*jaw + 0.53*temple) * smoothstep(-4.0,46.0,p.z);
  // Beneath the chin, deepen the entire last band of skin as it
  // disappears into the V of the cowl, including its stepped edges.
  float neck = smoothstep(86.0,122.0,-f.y)*(1.0-smoothstep(35.0,67.0,p.z));
  float collar = smoothstep(125.0,191.0,-f.y+1.52*x);
  float shade = (1.0-0.26*cool-front*(0.17*fold+0.27*lip))
    * (1.0-neck*(0.34+0.55*collar));
  return vec4(shade*(vec3(0.89,0.96,1.03)+vec3(0.09,-0.07,-0.06)*warm
    + vec3(-0.085,0.012,-0.025)*cool),warm);
}
`

export const wrapLight = /* glsl */ `
  {
    float grazing = 1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);
    vec3 scatter = diffuseColor.rgb * (reflectedLight.indirectDiffuse + 0.22*reflectedLight.directDiffuse);
    outgoingLight += scatter * vec3(0.48,0.13,0.085) * (0.12+astraTone.a*0.56+grazing*grazing);
  }
`

export const tailoring = /* glsl */ `
  {
    float x = abs(vAstraBind.x);
    float y = vAstraBind.y;
    float belt = 1.0-smoothstep(16.0,80.0,abs(y-1081.0));
    float hem = 1.0-smoothstep(8.0,46.0,abs(y-475.0));
    float sleeve = smoothstep(254.0,376.0,x)*(1.0-smoothstep(0.0,80.0,abs(x-516.0)));
    float cowl = (1.0-smoothstep(65.0,185.0,x))*smoothstep(1350.0,1510.0,y);
    float valley = smoothstep(0.1,0.76,-vAstraSlope);
    diffuseColor.rgb *= 1.04-0.24*belt-0.14*hem-0.16*sleeve-0.24*cowl
      - valley*(0.14+0.11*smoothstep(1280.0,1470.0,y));
  }
`

// Move pigment under the cornea. The lids cover the original eye cap,
// so the silhouette and depth test stay exactly those of the socket.
export const eyePigment = /* glsl */ `
  vec2 astraIris = (vMapUv-0.5)*4.74 - uAstraEyes.xy*vec2(0.166,-0.166);
  float astraRadius = length(astraIris);
  vec2 astraUV = clamp(0.5+astraIris*0.211,vec2(0.001),vec2(0.999));
  vec3 astraColor = texture2D(map,astraUV).rgb;
  float astraRing = smoothstep(0.75,0.98,astraRadius)*(1.0-smoothstep(0.98,1.11,astraRadius));
  astraColor *= mix(1.27,0.59,smoothstep(0.74,1.05,astraRadius))*(1.0-0.58*astraRing);
  diffuseColor.rgb *= astraColor;
`

export const eyelids = /* glsl */ `
  {
    float x = (abs(vAstraBind.x)-uAstraFace.x)/13.8;
    float y = vAstraBind.y-uAstraFace.y;
    float curve = max(0.0,1.0-x*x);
    float focus = max(0.0,uAstraEyes.w);
    float closeY = -1.9*curve+0.45*x;
    float top = mix((4.15-1.35*focus)*curve+0.45*x+0.2*uAstraEyes.y, closeY, uAstraEyes.z);
    float bottom = mix((-5.7+0.74*abs(uAstraEyes.w))*curve+0.45*x, closeY, uAstraEyes.z);
    float aa = clamp(fwidth(y)*0.52,0.28,1.15);
    float lid = smoothstep(-aa,aa,max(y-top,bottom-y));
    lid = max(lid,smoothstep(0.88,1.0,uAstraEyes.z));
    float shade = smoothstep(0.0,5.8,top-y);
    float lash = 1.0-smoothstep(0.32,1.02+aa,abs(y-top));
    vec2 uvLid = vec2(0.482+sign(vAstraBind.x)*(0.073+0.027*x), y>top ? 0.282 : 0.329);
    vec3 pigment = texture2D(uAstraSkin,uvLid).rgb * uAstraTint;
    vec3 lidLight = pigment * (0.94*irradiance*RECIPROCAL_PI + 0.22*reflectedLight.directDiffuse)
      * vec3(0.96,0.87,0.82);
    vec2 spec = astraIris+vec2(0.28,0.12);
    float glint = 1.0-smoothstep(0.065,0.19+0.26*fwidth(astraRadius),length(spec));
    outgoingLight *= 0.54+0.46*shade;
    outgoingLight += vec3(0.78,0.91,1.0)*glint*(0.27+0.73*shade);
    outgoingLight = mix(outgoingLight,lidLight,lid)*(1.0-0.61*lash);
  }
`
