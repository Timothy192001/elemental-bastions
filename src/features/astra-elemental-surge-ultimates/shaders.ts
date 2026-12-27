import { FLOW_GLSL } from '../../game/element-glsl.ts'

// uAge is relative to the outward hit. Tide and Gale draw in before zero.
// uKind follows the charge system's order of Stone, Flame, Tide and Gale.
const common = /* glsl */ `
  uniform float uKind, uAge, uGather, uFront, uReach, uMotion;
  uniform vec3 uTint;
  uniform vec2 uSlope;
  const float tau = 6.2831853;
  vec3 place(vec2 offset, float height) {
    return vec3(offset.x, height + dot(uSlope, offset), offset.y);
  }
  vec2 radial(float a) { return vec2(sin(a), cos(a)); }
  float fade(float a, float b) { return 1. - smoothstep(a, b, uAge); }
`

const output = /* glsl */ `
    float cover = clamp(max(gl_FragColor.a, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))), .001, 1.);
    gl_FragColor.rgb /= cover;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= cover;
  }
`

// The outer warning line gives way to the bright moving edge at the hit.
// The other sheets form fractures, twisting ribbons or an overturning wave.
export const flow = {
  vertexShader: common + /* glsl */ `
    varying vec2 vUv;
    varying float vAlpha, vSheet;
    void main() {
      float i = float(gl_InstanceID);
      float u = uv.x, v = uv.y, a = u*tau;
      float t = uAge*uMotion;
      float r, h = .105;
      vUv = uv;
      vSheet = i;
      if (i < .5) {
        float edge = uAge < 0. ? uReach : uFront;
        r = max(.02, edge + (v-.5)*1.05);
        vAlpha = uAge < 0. ? .12+.26*uGather : fade(.48,.92);
      } else if (uKind < .5) {
        vec4 seed = instanceMatrix[0];
        float s = u * (.68+.32*seed.x);
        float jag = sin(27.*u+seed.y*8.) + .56*sin(53.*u);
        a = (i+seed.z*.4)*tau/8. + .067*jag;
        r = .5 + s*(max(.6,uFront)-.5);
        vAlpha = step(0.,uAge)*fade(.4,1.06)*(1.-s*.7);
        vec2 shift = radial(a+1.57)*(v-.5)*(.84-.6*s);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(place(radial(a)*r+shift,h),1.);
        return;
      } else if (uKind < 1.5 || uKind > 2.5) {
        bool fire = uKind < 1.5;
        float lift = fire ? 6.6 : 5.2;
        float slam = fire ? smoothstep(-.12,.06,uAge) : 0.;
        float widen = smoothstep(0.,.48,uAge);
        a = i*tau/3. + (fire ? 10. : -13.)*u + t*10.;
        r = (fire ? .54+1.22*u*u : 1.1+3.3*u*u) + .18*sin(3.*a+5.*t);
        r += widen*(1.8+u) + (v-.5)*.46;
        h = .14 + lift*u*(.38+.62*uGather)*(1.-.83*slam) + (v-.5)*(fire ? 1.64 : .75);
        vAlpha = uGather*fade(.08,.6)*smoothstep(0.,.1,u)*(1.-smoothstep(.68,1.,u));
      } else {
        // Swell during the pull. The lip overtakes the foot as the wave breaks.
        float wake = smoothstep(-.95,0.,uAge);
        float crest = v*2.34 + smoothstep(0.,.48,uAge)*.8*v;
        float roll = 1.-cos(crest);
        float surge = uAge < 0. ? 3.8*(1.-wake) : uFront;
        r = max(.18, surge + (roll-.9)*1.42 + .22*sin(a*7.+t*6.)*v);
        h += sin(crest)*(.7+2.8*wake+.36*sin(a*5.-t*9.))*fade(.18,.64);
        vAlpha = smoothstep(-1.,-.45,uAge)*fade(.26,.69);
      }
      gl_Position = projectionMatrix*modelViewMatrix*vec4(place(radial(a)*r,h),1.);
      vAlpha *= smoothstep(.6,3.2,gl_Position.w);
    }
  `,
  fragmentShader: common + FLOW_GLSL + /* glsl */ `
    varying vec2 vUv;
    varying float vAlpha, vSheet;
    void main() {
      float u = vUv.x, v = vUv.y;
      float t = uAge*uMotion;
      float edge = 1.-abs(2.*v-1.);
      float n = ebNoise(vec2(u*4.-t, v*.32)).r;
      float fine = ebNoise(vec2(u*9.+.21-t*1.6,v*.85)).g;
      float grain = n*.7 + fine*.3;
      vec3 col;
      float alpha;
      if (vSheet < .5 || uKind < .5) {
        float core = smoothstep(.78,.97,edge);
        col = uTint*edge*edge*(.45+grain) + core*(uTint+.62);
        alpha = .24*core;
      } else if (uKind < 1.5) {
        float heat = smoothstep(.14,.96,.71*edge + grain - .36);
        col = ebFire(heat)*heat*1.6;
        alpha = .62*heat;
      } else if (uKind < 2.5) {
        float foam = smoothstep(.8,1.19,v*.74+grain);
        col = mix(vec3(.01,.15,.4),vec3(.06,.66,.86),grain);
        col += vec3(.82,1.,1.)*foam;
        alpha = (.48+.42*foam)*smoothstep(.0,.2,v)*(1.-smoothstep(.82,1.,v));
        col *= alpha;
      } else {
        vec2 w = ebStreak(vec2(u*3.-t,0.),vec2(v*.74,t*.52));
        alpha = edge*(.28+.68*w.x);
        col = (uTint*.54+vec3(w.y))*alpha;
      }
      gl_FragColor = vec4(col,alpha)*vAlpha;
  ` + output,
}

// Smoke, a soft luminous core, and sparks that spiral up then scatter.
export const particles = {
  vertexShader: common + /* glsl */ `
    varying vec2 vP;
    varying float vType, vAlpha, vSeed;
    void main() {
      vec4 seed = instanceMatrix[0];
      float t = max(0.,uAge);
      float phase = uAge*uMotion;
      float k = fract(seed.y+phase*.92);
      float a = seed.x*tau + min(phase,0.)*8.;
      float r, h;
      vec2 span;
      vP = position.xy;
      vSeed = seed.x;
      vType = gl_InstanceID == 0 ? 0. : (gl_InstanceID % 7 == 1 ? 1. : 2.);
      if (vType < .5) {
        r = 0.;
        h = .55 + 1.92*(1.-smoothstep(-.16,0.,uAge));
        span = vec2(1.68,2.55)*(.4+.6*uGather)*(1.+t*3.);
        vAlpha = uGather*fade(.0,.42);
      } else if (vType < 1.5) {
        r = .98 + seed.z*2.5 + t*2.;
        h = .48 + k*.75 + 1.1*t;
        span = vec2(.44+seed.w*.57+t*.86);
        vAlpha = smoothstep(-.1,.16,uAge)*fade(.48,1.24);
      } else {
        r = .58 + seed.z*1.3 + t*(2.+6.*seed.w);
        h = .22 + k*k*3.6;
        if (uAge >= 0.) {
          h = .22 + seed.y*seed.y*3.6 + (1.2+seed.z*6.)*t - 7.4*t*t;
          if (uKind > 2.5) a += phase*4.;
        }
        span = vec2(.042,.14)*(.5+seed.w);
        vAlpha = uGather*fade(.48,1.13)*smoothstep(.02,.33,h);
      }
      vec4 p = modelViewMatrix*vec4(place(radial(a)*r,h),1.);
      p.xy += span*vP;
      vAlpha *= smoothstep(.6,3.2,-p.z);
      gl_Position = projectionMatrix*p;
    }
  `,
  fragmentShader: common + FLOW_GLSL + /* glsl */ `
    varying vec2 vP;
    varying float vType, vAlpha, vSeed;
    void main() {
      float d = length(vP);
      float glow = max(0.,1.-d);
      float n = ebNoise(vP*.23+vec2(vSeed,-uAge*.47*uMotion)).r;
      if (vType < .5) {
        float hot = smoothstep(.56,.93,glow+.23*(n-.5));
        gl_FragColor = vec4(1.52*uTint*glow*glow+vec3(1.6)*hot,.4*hot);
      } else if (vType < 1.5) {
        float puff = .42*smoothstep(.08,.77,glow+n*.48-.23);
        gl_FragColor = vec4((vec3(.09)+uTint*.34)*puff,puff);
      } else {
        gl_FragColor = vec4((uTint*2.+vec3(.84))*glow,.5*glow);
      }
      gl_FragColor *= vAlpha;
  ` + output,
}

export const rocks = {
  vertexShader: common + /* glsl */ `
    varying vec3 vColor;
    void main() {
      vec4 seed = instanceMatrix[0];
      bool stone = uKind < .5;
      float late = seed.y*(stone ? .33 : .12);
      float t = max(0.,uAge-late);
      float a = seed.x*tau;
      float spin = seed.z*tau+t*(4.+seed.x*9.)*uMotion;
      mat2 turn = mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
      float radius = (stone ? .32+seed.w*.48 : .065+.12*seed.w);
      float flight = (5.+seed.w*4.)*t - 9.4*t*t;
      float size = radius*smoothstep(.0,.07,t)*fade(.72,1.24);
      float r = (stone ? 1.+seed.y*4. : 1.) + t*(1.+seed.z*4.);
      vec3 p = position*vec3(.91,.82,1.13);
      p.xy = turn*p.xy;
      p.yz = turn*p.yz;
      vec3 n = normal;
      n.xy = turn*n.xy;
      n.yz = turn*n.yz;
      float sun = .48+.39*n.y+.17*n.x;
      vColor = vec3(.27,.21,.16)*sun + uTint*max(0.,dot(n.xz,-radial(a)))*fade(.0,.8);
      vec4 centre = modelViewMatrix*vec4(place(radial(a)*r,flight),1.);
      centre.xyz += mat3(modelViewMatrix)*p*size*smoothstep(.9,3.,-centre.z);
      gl_Position = projectionMatrix*centre;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vColor;
    void main() {
      gl_FragColor = vec4(vColor,1.);
  ` + output,
}
